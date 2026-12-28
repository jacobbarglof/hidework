//! Rings, D-rings and clasps held by the leather. Each hangs on the part of its wire that the
//! leather holds (its bar) and swings about it: it falls with gravity, moves with the leather, and
//! stops against the leather, the floor and props.

use super::*;

/// How soon a swinging ring comes to rest (s): metal rubbing on leather.
const SWING_S: f64 = 0.16;
const STEPS: usize = 6;

/// How the leather holds the bar.
enum Held {
    /// In a fold: a point on each leg.
    Fold(Pt, Pt),
    /// Between two layers of a doubled strap: the same place on the other layer.
    Between(Pt),
    /// Through a hole near a cut edge: the nearest point of the edge.
    Hole(Pt),
    /// On the face of one layer.
    Face,
}

pub(super) struct Ring {
    /// Which piece of hardware this is (index into `SimInfo::hardware`).
    pub hw: usize,
    held: Held,
    at: Pt,
    /// Two points of the leather along the bar.
    along: (Pt, Pt),
    half_t: f64,
    wire: f64,
    /// Outline seen face on: along the bar, and away from it (m).
    rim: Vec<(f64, f64)>,
    /// Distance from the bar to the middle of its weight.
    middle: f64,
    /// How far a round ring's wire bows across the width of the strap.
    bow: f64,
    /// The strap is too wide to pass through it, so it cannot swing right over.
    wide: bool,
    bar: P3,
    axis: P3,
    /// Which way it points, away from the bar.
    way: P3,
    /// Where its weight is, and its speed.
    pub pos: P3,
    vel: P3,
    started: bool,
}

fn unit(a: P3) -> Option<P3> {
    let l = norm(a);
    (l > 1e-9).then(|| scale(a, 1.0 / l))
}

/// The turn (w, x, y, z) that takes x, y, z to these three square directions.
fn quat_of([x, y, z]: [P3; 3]) -> [f64; 4] {
    let trace = x[0] + y[1] + z[2];
    let q = if trace > 0.0 {
        [1.0 + trace, y[2] - z[1], z[0] - x[2], x[1] - y[0]]
    } else if x[0] > y[1] && x[0] > z[2] {
        [y[2] - z[1], 1.0 + x[0] - y[1] - z[2], y[0] + x[1], z[0] + x[2]]
    } else if y[1] > z[2] {
        [z[0] - x[2], y[0] + x[1], 1.0 + y[1] - x[0] - z[2], z[1] + y[2]]
    } else {
        [x[1] - y[0], z[0] + x[2], z[1] + y[2], 1.0 + z[2] - x[0] - y[1]]
    };
    let l = q.iter().map(|c| c * c).sum::<f64>().sqrt();
    q.map(|c| c / l)
}

/// The wire's radius and the outline of a loop of this kind and size (mm in, m out).
fn shape(kind: &str, s: f64) -> Option<(f64, Vec<(f64, f64)>)> {
    let mirrored = |half: &[(f64, f64)]| half.iter().flat_map(|&(x, z)| [(x, z), (-x, z)]).collect::<Vec<_>>();
    let round = |r: f64| (0..16).map(|k| std::f64::consts::TAU * k as f64 / 16.0).map(|a| (r * a.sin(), r - r * a.cos())).collect::<Vec<_>>();
    // The same proportions as the drawn models (ui/src/hardware/models.ts).
    let (wire, rim) = match kind {
        "o-ring" => {
            let w = (0.075 * s).max(1.2);
            (w, round(s / 2.0 + w))
        }
        "key-ring" => (1.0, round(s / 2.0)),
        "d-ring" => {
            let w = (0.075 * s).max(1.2);
            let a = s / 2.0 + w;
            (w, mirrored(&[(a, 0.0), (a, 0.28 * s), (0.75 * a, 0.28 * s + 0.41 * s), (0.0, 0.9 * s)]))
        }
        "square-ring" => {
            let w = (0.08 * s).max(1.3);
            let (x, z) = (s / 2.0 + w, 0.6 * s + 2.0 * w);
            (w, mirrored(&[(x, 0.0), (x, z)]))
        }
        "swivel-clasp" => {
            let w = (0.07 * s).max(1.3);
            let (x, z) = (s / 2.0 + w, 0.34 * s + 2.0 * w);
            (w, mirrored(&[(x, 0.0), (x, z), (0.25 * s, z + 1.3 * s)]))
        }
        _ => return None,
    };
    Some((wire / 1000.0, rim.into_iter().map(|(x, z)| (x / 1000.0, z / 1000.0)).collect()))
}

pub(super) struct Seed<'a> {
    pub hw: usize,
    pub place: &'a crate::model::HardwarePlacement,
    pub size_mm: f64,
    pub cp: &'a ComputedPiece,
    pub half_t: f64,
}

impl Ring {
    /// `find` gives the point of the leather at a place on the flat piece.
    pub fn new(seed: &Seed, find: impl Fn(Vec2) -> Option<Pt>, x: &[P3]) -> Option<Ring> {
        let (wire, rim) = shape(&seed.place.kind, seed.size_mm)?;
        let (cp, hw) = (seed.cp, seed.place);
        let long = rim.iter().map(|p| p.1).fold(0.0, f64::max);
        let round = matches!(hw.kind.as_str(), "o-ring" | "key-ring");
        let mid = |f: &crate::compute::FoldGeom| f.at + f.shift_mm / 2.0;
        let flat = |f: &crate::compute::FoldGeom| f.orientation == crate::model::Orientation::Horizontal;
        // Along the fold and across it.
        let put = |f: &crate::compute::FoldGeom, along: f64, across: f64| if flat(f) { v(along, across) } else { v(across, along) };
        let split = |f: &crate::compute::FoldGeom, p: Vec2| if flat(f) { (p.x, p.y) } else { (p.y, p.x) };
        let inside = |p: Vec2| crate::tooling::point_in_polygon(p, &cp.outline);
        let mut at2 = hw.at;
        let mut dir = v(hw.angle_deg.to_radians().cos(), hw.angle_deg.to_radians().sin());
        let mut held = None;
        if let Some(f) = cp.folds.iter().find(|f| (split(f, hw.at).1 - mid(f)).abs() < f.shift_mm / 2.0 + 4.0) {
            let along = split(f, hw.at).0;
            let leg = f.shift_mm / 2.0 + 6.0;
            at2 = put(f, along, mid(f));
            dir = put(f, 1.0, 0.0);
            held = Some(Held::Fold(find(put(f, along, mid(f) - leg))?, find(put(f, along, mid(f) + leg))?));
        }
        if held.is_none() {
            let here = find(hw.at)?.pos(x);
            held = cp.folds.iter().find_map(|f| {
                let (along, across) = split(f, hw.at);
                let q = put(f, along, 2.0 * mid(f) - across);
                let p = if inside(q) { find(q)? } else { return None };
                (norm(sub(p.pos(x), here)) < 4.0 * seed.half_t + 0.006).then_some(Held::Between(p))
            });
        }
        if held.is_none() && round {
            let n = cp.outline.len();
            let edge = (0..n)
                .map(|i| {
                    let (a, b) = (cp.outline[i], cp.outline[(i + 1) % n]);
                    let ab = b - a;
                    a + ab * (((hw.at - a).dot(ab)) / ab.dot(ab).max(1e-9)).clamp(0.0, 1.0)
                })
                .min_by(|a, b| a.dist(hw.at).total_cmp(&b.dist(hw.at)))?;
            if edge.dist(hw.at) < 0.45 * seed.size_mm {
                held = Some(Held::Hole(find(edge)?));
            }
        }
        // The strap's width where the bar lies: how far the leather goes each way along it.
        let reach = |sign: f64| (1..200).map(|k| k as f64 * 0.5).take_while(|&d| inside(at2 + dir * (sign * d))).last().unwrap_or(0.0);
        let half_w = reach(1.0).min(reach(-1.0)) / 1000.0;
        let r = long / 2.0;
        let bow = if !round || matches!(held, Some(Held::Hole(_))) { 0.0 } else { r - (r * r - half_w.min(0.8 * r).powi(2)).sqrt() };
        Some(Ring {
            hw: seed.hw,
            held: held.unwrap_or(Held::Face),
            at: find(at2)?,
            along: (find(at2 - dir * 3.0)?, find(at2 + dir * 3.0)?),
            half_t: seed.half_t,
            wire,
            middle: if round { r } else { 0.45 * long },
            bow,
            wide: half_w * 2000.0 > seed.size_mm + 0.5,
            rim,
            bar: [0.0; 3],
            axis: [1.0, 0.0, 0.0],
            way: [0.0, 0.0, -1.0],
            pos: [0.0; 3],
            vel: [0.0; 3],
            started: false,
        })
    }

    /// Where the leather holds the bar now: the bar's middle, its direction, which way is out of
    /// the leather, and how far from there the ring can swing.
    fn seat(&self, x: &[P3], normal: P3) -> (P3, P3, P3, f64) {
        let p = self.at.pos(x);
        // The grain is on the side the normal points away from.
        let grain = scale(normal, -1.0);
        let along = unit(sub(self.along.1.pos(x), self.along.0.pos(x))).unwrap_or(self.axis);
        let long = self.rim.iter().map(|q| q.1).fold(0.0, f64::max);
        let quarter = std::f64::consts::FRAC_PI_2;
        // The angle that keeps its far end clear of leather lying `h` off the bar.
        let lift = |h: f64| (h / long).clamp(0.0, 0.9).asin();
        let square = |o: P3, a: P3| unit(sub(o, scale(a, dot(o, a))));
        match &self.held {
            Held::Fold(a, b) => {
                let (a, b) = (a.pos(x), b.pos(x));
                let back = sub(p, scale(add(a, b), 0.5));
                // Hardly bent yet: it lies against the flesh side.
                let out = if norm(back) > 0.001 { square(back, along) } else { None }.or_else(|| square(grain, along)).unwrap_or(self.way);
                let leg = unit(sub(a, p)).map_or(quarter, |l| dot(l, scale(out, -1.0)).clamp(-1.0, 1.0).acos());
                let open = std::f64::consts::PI - leg - lift(2.0 * self.half_t + self.wire);
                (sub(p, scale(out, self.half_t + self.wire)), along, out, if self.wide { open.min(quarter) } else { open })
            }
            Held::Between(m) => {
                let m = m.pos(x);
                let gap = sub(p, m);
                let out = square(gap, along).or_else(|| square(grain, along)).unwrap_or(self.way);
                let mid = scale(add(p, m), 0.5);
                (mid, along, out, quarter - lift(0.5 * norm(gap) + self.half_t + self.wire))
            }
            Held::Hole(e) => {
                let out = square(sub(e.pos(x), p), normal).unwrap_or(self.way);
                (p, normal, out, 1.4)
            }
            Held::Face => {
                let out = square(grain, along).unwrap_or(self.way);
                (add(p, scale(out, self.half_t + self.wire)), along, out, quarter)
            }
        }
    }

    /// How far the bowed wire may stand off the bar before it shows through the leather.
    fn cover(&self, x: &[P3]) -> f64 {
        let to_face = match &self.held {
            Held::Between(m) => 0.5 * norm(sub(self.at.pos(x), m.pos(x))) + self.half_t - self.wire,
            Held::Fold(..) => 2.0 * self.half_t,
            Held::Hole(_) | Held::Face => return f64::INFINITY,
        };
        (to_face - 0.0002).max(0.0004)
    }

    /// How far the middle of the wire lies behind the bar. A round ring slides so its bow lies
    /// between the layers, or over them once it is turned back, and never through them.
    fn slide(&self, cover: f64, way: P3, out: P3) -> f64 {
        let c = dot(way, out).clamp(-1.0, 1.0);
        let room = cover / (1.0 - c * c).sqrt().max(1e-3);
        let free = 0.5 * self.bow * (1.0 + c);
        if 2.0 * room < self.bow { 0.5 * self.bow } else { free.min(room).max(self.bow - room) }
    }

    /// One frame. Its weight is already on the leather, so it does not pull back.
    pub fn step(&mut self, x: &[P3], normal: P3, props: &[Prop]) {
        let (bar, axis, out, mut open) = self.seat(x, normal);
        let cover = self.cover(x);
        if 2.0 * cover < self.bow {
            // The strap is stiff across its width: the ring turns only until its bow meets the leather.
            open = open.min((2.0 * cover / self.bow).asin());
        }
        let across = cross(axis, out);
        let flatten = |w: P3| unit(sub(w, scale(axis, dot(w, axis))));
        // The table is harder than the leather: against it, the ring presses a little into the strap.
        let within = |w: P3, give: f64| {
            let turn = dot(w, across).atan2(dot(w, out));
            let t = turn.clamp(-open - give, open + give);
            add(scale(out, t.cos()), scale(across, t.sin()))
        };
        if !self.started {
            self.started = true;
            self.way = out;
            self.pos = add(bar, scale(out, self.middle));
        }
        let dt = DT / STEPS as f64;
        let mut way = self.way;
        for _ in 0..STEPS {
            let vel = scale(add(self.vel, [0.0, 0.0, -G * dt]), (-dt / SWING_S).exp());
            let to = add(self.pos, scale(vel, dt));
            way = within(flatten(sub(to, bar)).or_else(|| flatten(way)).unwrap_or(out), 0.0);
            let slid = |way: P3| sub(bar, scale(way, self.slide(cover, way, out)));
            // The floor and props turn it about its bar.
            for _ in 0..3 {
                let mut deepest = (0.0, 0.0);
                for &(s, z) in self.rim.iter().filter(|q| q.1 > 0.3 * self.middle) {
                    let p = add(slid(way), add(scale(axis, s), scale(way, z)));
                    let hit = |d: f64, n: P3, best: &mut (f64, f64)| {
                        let lever = dot(n, cross(axis, way)) * z;
                        let turn = (self.wire - d) / if lever.abs() < 0.2 * z { 0.2 * z * if lever < 0.0 { -1.0 } else { 1.0 } } else { lever };
                        if d < self.wire && turn.abs() > best.0 {
                            *best = (turn.abs(), turn);
                        }
                    };
                    hit(p[2], [0.0, 0.0, 1.0], &mut deepest);
                    for prop in props {
                        let d = sdf_prop(prop, p);
                        if d < self.wire {
                            hit(d, gradient(|q| sdf_prop(prop, q), p), &mut deepest);
                        }
                    }
                }
                if deepest.0 < 1e-5 {
                    break;
                }
                let t = deepest.1.clamp(-0.3, 0.3);
                way = within(add(scale(way, t.cos()), scale(cross(axis, way), t.sin())), 0.35);
            }
            let now = add(bar, scale(way, self.middle));
            self.vel = scale(sub(now, self.pos), 1.0 / dt);
            let fast = norm(self.vel);
            if fast > 3.0 {
                self.vel = scale(self.vel, 3.0 / fast);
            }
            self.pos = now;
        }
        self.bar = sub(bar, scale(way, self.slide(cover, way, out)));
        (self.axis, self.way) = (axis, way);
    }

    /// The way the leather faces where it is held.
    pub fn normal(&self, x: &[P3]) -> P3 {
        let [a, b, c] = self.at.v;
        unit(cross(sub(x[b], x[a]), sub(x[c], x[a]))).unwrap_or([0.0, 0.0, 1.0])
    }

    pub fn still(&mut self) {
        self.vel = [0.0; 3];
    }

    /// The middle of its bar (m), and its turn: x along the bar, z away from it (w, x, y, z).
    pub fn place(&self) -> (P3, [f64; 4]) {
        let y = cross(self.way, self.axis);
        (self.bar, quat_of([self.axis, y, self.way]))
    }

    /// The lowest its wire reaches (m).
    #[cfg(test)]
    pub fn lowest(&self) -> f64 {
        self.rim.iter().map(|&(s, z)| self.bar[2] + s * self.axis[2] + z * self.way[2]).fold(f64::MAX, f64::min) - self.wire
    }

    #[cfg(test)]
    pub fn way(&self) -> P3 {
        self.way
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settled(id: &str) -> Sim {
        let mut s = Sim::new(&crate::templates::by_id(id).unwrap(), SimSpec { resolution: 300, ..Default::default() }).unwrap();
        s.step(400);
        s
    }

    #[test]
    fn rings_rest_on_the_floor_with_their_leather() {
        for id in ["key-fob", "dog-collar", "camera-strap", "plant-hanger"] {
            let s = settled(id);
            assert!(!s.rings.is_empty(), "{id} has a ring");
            assert!(s.settled, "{id} came to rest");
            for r in &s.rings {
                eprintln!("{id}: lowest {:.1} mm, way {:.2?}", r.lowest() * 1e3, r.way());
                assert!(r.lowest() > -0.0015, "{id}: {:.1} mm into the floor", r.lowest() * 1e3);
            }
        }
    }

    #[test]
    fn a_key_ring_hangs_straight_down_from_a_fob_held_by_its_end() {
        let mut s = settled("key-fob");
        let v0 = s.vertex_at("fob", v(11.0, 4.0)).unwrap();
        let up = scale(s.x[v0], 1e3);
        for k in 1..=60 {
            s.drag(Some(v0), [up[0], up[1], up[2] + 3.0 * k as f64], 8.0).unwrap();
            s.step(2);
        }
        s.step(300);
        assert!(s.rings[0].way()[2] < -0.97, "points {:.2?}", s.rings[0].way());
        let ring = s.rings[0].pos;
        assert!(ring[2] < s.x[v0][2] - 0.05, "it hangs below the hand");
    }
}
