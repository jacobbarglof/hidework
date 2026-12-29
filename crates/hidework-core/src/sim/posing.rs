//! What the 3D view is for: posing the piece and leaving it posed, putting real things inside and
//! measuring how they fit, and seeing whether it sits well on its own.

use super::*;
use super::layup::turned;

/// How long a thing put inside takes to swell to its full thickness (seconds).
const GROW_S: f64 = 0.5;
/// Air kept between an object and the leather's surface (m).
const SKIN: f64 = 0.0001;
/// Fastest that things found overlapping are eased apart (m/s), so nothing is thrown out.
const EASE: f64 = 0.12;
/// Friction of smooth leather on the smooth things that go in it, as a share of the floor's.
const SMOOTH: f64 = 0.4;
/// Stretch of the leather round a thing (its worst tenth, on this mesh) where it counts as tight,
/// and where it will not take any more.
const TIGHT: f64 = 0.045;
const FULL: f64 = 0.09;

fn unit(a: P3) -> P3 {
    scale(a, 1.0 / norm(a).max(1e-12))
}

/// A rigid thing: its place, how it is turned, and its motion.
pub(super) struct Obj {
    pub spec: ObjectSpec,
    pub pos: P3,
    /// Unit quaternion (w, x, y, z).
    pub rot: [f64; 4],
    pub vel: P3,
    pub spin: P3,
    pub mass: f64,
    /// Moments of inertia about its own axes.
    inertia: P3,
    pub touching: bool,
    /// Share of its thickness it has reached (put between two layers it starts thin and swells,
    /// so it opens the pocket the way a hand sliding it in would), and along which of its axes.
    grow: f64,
    axis: usize,
    /// Seconds more that the leather slides freely over it, finding its place.
    ease: f64,
    /// The leather would not open far enough for it.
    stuck: bool,
    /// It was put inside, not dropped.
    inside: bool,
    pub was: (P3, [f64; 4]),
}

impl Obj {
    pub fn new(spec: ObjectSpec) -> Obj {
        let mass = (spec.grams / 1000.0).max(0.001);
        let inertia = match spec.shape {
            Shape::Sphere { radius } => [0.4 * mass * (radius / 1000.0).powi(2); 3],
            Shape::Box { size } => {
                let q = size.map(|s| (s / 1000.0).powi(2));
                [mass * (q[1] + q[2]) / 12.0, mass * (q[0] + q[2]) / 12.0, mass * (q[0] + q[1]) / 12.0]
            }
            Shape::Cylinder { radius, height } => {
                let (r2, h2) = ((radius / 1000.0).powi(2), (height / 1000.0).powi(2));
                let side = mass * (3.0 * r2 + h2) / 12.0;
                [side, side, mass * r2 / 2.0]
            }
        };
        let l = spec.rot.iter().map(|a| a * a).sum::<f64>().sqrt();
        let rot = if l > 1e-9 { spec.rot.map(|a| a / l) } else { [1.0, 0.0, 0.0, 0.0] };
        let pos = mm(spec.pos);
        Obj { pos, rot, vel: [0.0; 3], spin: [0.0; 3], mass, inertia: inertia.map(|i| i.max(1e-9)), touching: false, grow: 1.0, axis: 2, ease: 0.0, stuck: false, inside: false, was: (pos, rot), spec }
    }

    /// Back where it was put.
    pub fn home(&mut self) {
        *self = Obj { inside: self.inside, axis: self.axis, ..Obj::new(self.spec.clone()) };
    }

    pub fn still(&mut self) {
        self.vel = [0.0; 3];
        self.spin = [0.0; 3];
    }

    pub fn finite(&self) -> bool {
        self.pos.iter().chain(&self.rot).all(|c| c.is_finite())
    }

    /// The shape at its present size.
    fn shape(&self) -> Shape {
        let g = self.grow;
        match self.spec.shape {
            Shape::Box { mut size } => {
                size[self.axis] *= g;
                Shape::Box { size }
            }
            Shape::Sphere { radius } => Shape::Sphere { radius: radius * g },
            Shape::Cylinder { radius, height } => Shape::Cylinder { radius: radius * g, height },
        }
    }

    /// Radius of a box's edges: real things are not knife sharp, and round edges take up less leather.
    fn round(&self) -> f64 {
        match self.shape() {
            Shape::Box { size } => (0.49 * size[0].min(size[1]).min(size[2]) / 1000.0).min(0.004),
            _ => 0.0,
        }
    }

    /// A box's thinnest way.
    fn thin(&self) -> usize {
        let Shape::Box { size } = self.spec.shape else { return 2 };
        (0..3).min_by(|&a, &b| size[a].total_cmp(&size[b])).unwrap()
    }

    /// Radius of its corners seen flat on, inside the rounding of its edges.
    fn corner(&self) -> f64 {
        let (h, t) = (self.half(), self.thin());
        let most = h[(t + 1) % 3].min(h[(t + 2) % 3]) - self.round();
        (self.spec.corner_mm / 1000.0 - self.round()).clamp(0.0, most.max(0.0))
    }

    /// Distance from its surface to a point in its own axes (m).
    fn distance(&self, p: P3) -> f64 {
        match self.shape() {
            Shape::Box { .. } => {
                let (h, r, c) = (self.half(), self.round(), self.corner());
                let t = self.thin();
                let (a, b) = ((t + 1) % 3, (t + 2) % 3);
                let q = [p[a].abs() - (h[a] - r - c), p[b].abs() - (h[b] - r - c)];
                let flat = q[0].max(0.0).hypot(q[1].max(0.0)) + q[0].max(q[1]).min(0.0) - c;
                let up = p[t].abs() - (h[t] - r);
                flat.max(0.0).hypot(up.max(0.0)) + flat.max(up).min(0.0) - r
            }
            s => sdf_shape(&s, p),
        }
    }

    fn local(&self, p: P3) -> P3 {
        let q = self.rot;
        turned([q[0], -q[1], -q[2], -q[3]], sub(p, self.pos))
    }

    fn world(&self, p: P3) -> P3 {
        add(self.pos, turned(self.rot, p))
    }

    /// Radius of the ball round its centre that holds all of it.
    fn reach(&self) -> f64 {
        match self.spec.shape {
            Shape::Sphere { radius } => radius / 1000.0,
            Shape::Box { size } => norm(size) / 2000.0,
            Shape::Cylinder { radius, height } => radius.hypot(height / 2.0) / 1000.0,
        }
    }

    /// Half extents along its own axes (m).
    fn half(&self) -> P3 {
        match self.shape() {
            Shape::Sphere { radius } => [radius / 1000.0; 3],
            Shape::Box { size } => size.map(|s| s / 2000.0),
            Shape::Cylinder { radius, height } => [radius / 1000.0, radius / 1000.0, height / 2000.0],
        }
    }

    fn turn_inertia(&self, k: P3) -> P3 {
        let q = self.rot;
        let l = turned([q[0], -q[1], -q[2], -q[3]], k);
        turned(q, [l[0] / self.inertia[0], l[1] / self.inertia[1], l[2] / self.inertia[2]])
    }

    /// How readily the point `r` from its centre gives along `n`.
    fn give(&self, r: P3, n: P3) -> f64 {
        let k = cross(r, n);
        1.0 / self.mass + dot(k, self.turn_inertia(k))
    }

    /// A push `j` (mass times distance) at `r` from its centre.
    fn push(&mut self, r: P3, j: P3) {
        self.pos = add(self.pos, scale(j, 1.0 / self.mass));
        let d = self.turn_inertia(cross(r, j));
        self.rotate(d);
        self.touching = true;
    }

    fn rotate(&mut self, d: P3) {
        let l = norm(d);
        if l < 1e-15 {
            return;
        }
        let (s, c) = ((l / 2.0).sin() / l, (l / 2.0).cos());
        let (a, q) = ([c, d[0] * s, d[1] * s, d[2] * s], self.rot);
        let r = [
            a[0] * q[0] - a[1] * q[1] - a[2] * q[2] - a[3] * q[3],
            a[0] * q[1] + a[1] * q[0] + a[2] * q[3] - a[3] * q[2],
            a[0] * q[2] - a[1] * q[3] + a[2] * q[0] + a[3] * q[1],
            a[0] * q[3] + a[1] * q[2] - a[2] * q[1] + a[3] * q[0],
        ];
        let l = r.iter().map(|v| v * v).sum::<f64>().sqrt().max(1e-12);
        self.rot = r.map(|v| v / l);
    }

    /// How far the bit of it now at `r` from its centre has moved this substep.
    fn moved(&self, r: P3) -> P3 {
        let q = self.rot;
        let own = turned([q[0], -q[1], -q[2], -q[3]], r);
        sub(add(self.pos, r), add(self.was.0, turned(self.was.1, own)))
    }

    /// Points on its surface that rest on a floor or press into leather (own axes, m): corners,
    /// and along the edges about every `step`. A box's lie `round()` inside its surface.
    fn rim(&self, step: f64) -> Vec<P3> {
        let h = self.half().map(|h| h - self.round());
        let mut out = Vec::new();
        match self.spec.shape {
            Shape::Sphere { .. } => {}
            Shape::Box { .. } => {
                for a in 0..3 {
                    let (b, c) = ((a + 1) % 3, (a + 2) % 3);
                    let n = ((2.0 * h[a] / step).ceil() as usize).clamp(1, 24);
                    for (sb, sc) in [(-1.0, -1.0), (-1.0, 1.0), (1.0, -1.0), (1.0, 1.0)] {
                        for k in 0..=n {
                            let mut p = [0.0; 3];
                            p[a] = h[a] * (2.0 * k as f64 / n as f64 - 1.0);
                            p[b] = h[b] * sb;
                            p[c] = h[c] * sc;
                            // Round the corners seen flat on.
                            let t = self.thin();
                            let (i, j) = ((t + 1) % 3, (t + 2) % 3);
                            let (r, di, dj) = (self.corner(), p[i].abs() - h[i] + self.corner(), p[j].abs() - h[j] + self.corner());
                            if di > 0.0 && dj > 0.0 {
                                let l = di.hypot(dj);
                                p[i] -= p[i].signum() * di * (1.0 - r / l);
                                p[j] -= p[j].signum() * dj * (1.0 - r / l);
                            }
                            out.push(p);
                        }
                    }
                }
            }
            Shape::Cylinder { .. } => {
                for k in 0..16 {
                    let t = std::f64::consts::TAU * k as f64 / 16.0;
                    for z in [-h[2], h[2]] {
                        out.push([h[0] * t.cos(), h[0] * t.sin(), z]);
                    }
                }
            }
        }
        out
    }
}

/// How something put inside fits.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fit {
    pub id: String,
    pub name: String,
    /// "fits", "tight" (the leather is forced), "out" (part of it sticks out) or "loose" (it is
    /// not inside anything).
    pub verdict: String,
    /// Room left across its thickness, its width and its length (mm); none where that way is open.
    pub spare_mm: [Option<f64>; 3],
    /// How far it sticks out of the open side (mm).
    pub out_mm: f64,
    /// How much of its thickness there was no room for (mm).
    pub over_mm: f64,
    pub message: String,
}

/// How the piece sits, left to itself.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sit {
    /// "stands", "leans", "slumps", "falls", "lies" (flat goods) or "held" (posed by hand).
    pub verdict: String,
    pub lean_deg: f64,
    /// How far it can be tipped before it goes over.
    pub tips_at_deg: f64,
    pub height_mm: f64,
    pub message: String,
}

/// A place between two layers of leather: its middle, the way across, how far apart they are.
#[derive(Clone, Copy)]
struct Gap {
    mid: P3,
    n: P3,
    u: P3,
    w: P3,
    wide: f64,
}

fn percentile(mut v: Vec<f64>, at: f64) -> Option<f64> {
    if v.is_empty() {
        return None;
    }
    v.sort_by(f64::total_cmp);
    Some(v[((v.len() - 1) as f64 * at) as usize])
}

impl Sim {
    // ---------- holding a pose ----------

    /// Leave the leather held where it is at `vertex`, as if a hand stayed there.
    pub fn hold(&mut self, id: &str, vertex: usize, radius_mm: f64) -> Result<(), String> {
        if vertex >= self.x.len() {
            return Err("No such vertex".into());
        }
        if self.hanging.is_some() {
            return self.pin(id, vertex);
        }
        self.release_near(vertex, radius_mm);
        let g = self.grip(vertex, radius_mm, self.x[vertex]);
        self.holds.push((id.to_string(), g));
        self.wake();
        Ok(())
    }

    /// Let go everywhere: the piece settles under its own weight.
    pub fn let_go(&mut self) {
        self.holds.clear();
        self.drag = None;
        if self.hanging.is_some() {
            for id in self.pins.keys().filter(|k| k.starts_with("hold")).cloned().collect::<Vec<_>>() {
                let _ = self.unpin(&id);
            }
        }
        self.wake();
    }

    /// Where the leather is held (id, place in mm, the vertex).
    pub fn holds(&self) -> Vec<(String, [f64; 3], usize)> {
        self.holds.iter().map(|(id, g)| (id.clone(), scale(self.x[g.vertex], 1000.0), g.vertex)).collect()
    }

    /// Taking hold of a spot that is already held moves that hold instead of fighting it.
    pub(super) fn release_near(&mut self, vertex: usize, radius_mm: f64) {
        let (piece, at) = (self.piece_of[vertex], self.rest2d[vertex]);
        let (piece_of, rest2d) = (&self.piece_of, &self.rest2d);
        self.holds.retain(|(_, g)| piece_of[g.vertex] != piece || rest2d[g.vertex].dist(at) > radius_mm.max(g.radius_mm).max(12.0));
    }

    pub(super) fn grip(&self, v: usize, radius_mm: f64, target: P3) -> Grab {
        let (piece, at) = (self.piece_of[v], self.rest2d[v]);
        let verts = (0..self.x.len())
            .filter(|&k| k == v || (self.piece_of[k] == piece && self.rest2d[k].dist(at) <= radius_mm))
            .map(|k| (k, sub(self.x[k], self.x[v])))
            .collect();
        Grab { vertex: v, radius_mm, verts, target, at: self.x[v] }
    }

    // ---------- rigid things ----------

    /// Move the objects freely for one substep.
    pub(super) fn drift_objects(&mut self, dt: f64, damp: f64) {
        for o in self.objects.iter_mut() {
            o.was = (o.pos, o.rot);
            o.touching = false;
            for c in 0..3 {
                o.vel[c] *= damp;
                o.spin[c] *= damp;
            }
            // Going in, it is carried by a hand: it moves only as the leather makes room.
            if o.ease > 0.0 {
                o.still();
                o.ease -= dt;
            }
            o.vel[2] -= G * dt;
            o.pos = add(o.pos, scale(o.vel, dt));
            o.rotate(scale(o.spin, dt));
            if o.grow < 1.0 && !o.stuck {
                o.grow = (o.grow + dt / GROW_S).min(1.0);
            }
        }
    }

    /// The leather's points against the objects, both giving by their mass, with friction. A point
    /// on the floor or a pin cannot give way, so there the object does.
    pub(super) fn touch_objects(&mut self, dt: f64) {
        for o in self.objects.iter_mut() {
            let reach = o.reach();
            for i in 0..self.x.len() {
                let r = self.half_t[i] + SKIN;
                let far = sub(self.x[i], o.pos);
                if dot(far, far) > (reach + r).powi(2) {
                    continue;
                }
                let local = o.local(self.x[i]);
                let d = o.distance(local);
                if d >= r {
                    continue;
                }
                let n = turned(o.rot, gradient(|q| o.distance(q), local));
                let arm = sub(self.x[i], add(scale(n, d.max(0.0)), o.pos));
                let fixed = self.inv[i] == 0.0 || (self.supported[i] && n[2] < -0.3);
                let (wc, wo) = (if fixed { 0.0 } else { self.inv[i] }, o.give(arm, n));
                // Take back what they moved into each other; ease apart what overlapped before that.
                let closing = -dot(sub(sub(self.x[i], self.prev[i]), o.moved(arm)), n);
                let push = (closing + EASE * dt).clamp(0.0, r - d);
                let j = push / (wc + wo);
                self.x[i] = add(self.x[i], scale(n, wc * j));
                o.push(arm, scale(n, -j));
                let rel = sub(sub(self.x[i], self.prev[i]), o.moved(arm));
                let slip = sub(rel, scale(n, dot(rel, n)));
                let l = norm(slip);
                if l > 1e-12 && o.ease <= 0.0 {
                    let t = scale(slip, 1.0 / l);
                    let wo = o.give(arm, t);
                    let j = (l / (wc + wo)).min(SMOOTH * self.friction[i] * j);
                    self.x[i] = sub(self.x[i], scale(t, wc * j));
                    o.push(arm, scale(t, j));
                }
            }
        }
    }

    /// Corners and edges of the objects against the leather between its points, so a phone's corner
    /// does not show through a panel.
    /// Called every `skip` substeps, each `dt` long.
    pub(super) fn touch_edges(&mut self, dt: f64, skip: f64) {
        for o in self.objects.iter_mut() {
            let rim = o.rim(0.012);
            if rim.is_empty() {
                continue;
            }
            let reach = (o.reach() + 0.012).powi(2);
            let near: Vec<[usize; 3]> = self.tris.iter().copied().filter(|t| t.iter().any(|&k| { let d = sub(self.x[k], o.pos); dot(d, d) < reach })).collect();
            let h = o.half();
            // From this far inside it: half through a thin thing, well in from its edges.
            let inset = h.map(|h| h.min(0.014));
            for p in rim {
                // Out to the rounded edge itself.
                let out = gradient(|q| o.distance(q), scale(p, 1.0 + 1e-3));
                let p = add(p, scale(out, o.round()));
                let inner = [0, 1, 2].map(|c| p[c].signum() * (p[c].abs() - inset[c]).max(0.0));
                let (a, b) = (o.world(inner), o.world(p));
                let dir = sub(b, a);
                let len = norm(dir);
                if len < 1e-6 {
                    continue;
                }
                for t in &near {
                    let q = t.map(|k| self.x[k]);
                    let Some(s) = segment_hits(a, b, q) else { continue };
                    let at = add(a, scale(dir, s));
                    let (e1, e2, e) = (sub(q[1], q[0]), sub(q[2], q[0]), sub(at, q[0]));
                    let (d00, d01, d11, d20, d21) = (dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(e, e1), dot(e, e2));
                    let den = (d00 * d11 - d01 * d01).max(1e-18);
                    let (v, w) = ((d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den);
                    let bary = [1.0 - v - w, v, w];
                    // Part them straight across the leather, to the side the thing's middle is on.
                    let nt = unit(cross(e1, e2));
                    let n = if dot(nt, dir) < 0.0 { scale(nt, -1.0) } else { nt };
                    let deep = (1.0 - s) * dot(dir, n) + SKIN;
                    let wc: f64 = (0..3).map(|k| bary[k] * bary[k] * self.inv[t[k]]).sum();
                    let arm = sub(b, o.pos);
                    let skin = (0..3).fold([0.0; 3], |a, k| add(a, scale(sub(self.x[t[k]], self.prev[t[k]]), bary[k])));
                    let closing = dot(sub(o.moved(arm), skin), n);
                    let j = ((closing + EASE * dt) * skip).clamp(0.0, deep) / (wc + o.give(arm, n));
                    for k in 0..3 {
                        self.x[t[k]] = add(self.x[t[k]], scale(n, self.inv[t[k]] * bary[k] * j));
                    }
                    o.push(arm, scale(n, -j));
                }
            }
        }
    }

    /// Objects on the floor, on props and against each other; then their speeds. Returns the
    /// fastest.
    pub(super) fn land_objects(&mut self, dt: f64) -> f64 {
        let props = &self.spec.props;
        for o in self.objects.iter_mut() {
            let round = matches!(o.spec.shape, Shape::Sphere { .. });
            let points = if round { vec![[0.0; 3]] } else { o.rim(f64::INFINITY) };
            let r = if round { o.half()[0] } else { o.round() };
            for p in points {
                let at = o.world(p);
                let mut hits: Vec<(P3, f64)> = vec![];
                if at[2] < r {
                    hits.push(([0.0, 0.0, 1.0], r - at[2]));
                }
                for prop in props {
                    let d = sdf_prop(prop, at);
                    if d < r {
                        hits.push((gradient(|q| sdf_prop(prop, q), at), r - d));
                    }
                }
                for (n, push) in hits {
                    let arm = sub(sub(o.world(p), scale(n, r)), o.pos);
                    let j = push / o.give(arm, n);
                    o.push(arm, scale(n, j));
                    let m = o.moved(arm);
                    let slip = sub(m, scale(n, dot(m, n)));
                    let l = norm(slip);
                    if l > 1e-12 {
                        let t = scale(slip, 1.0 / l);
                        let j = (l / o.give(arm, t)).min(0.5 * j);
                        o.push(arm, scale(t, -j));
                    }
                }
            }
        }
        for a in 0..self.objects.len() {
            for b in 0..self.objects.len() {
                if a == b {
                    continue;
                }
                let gap = norm(sub(self.objects[a].pos, self.objects[b].pos));
                if gap > self.objects[a].reach() + self.objects[b].reach() {
                    continue;
                }
                let round = matches!(self.objects[a].spec.shape, Shape::Sphere { .. });
                let points = if round { vec![[0.0; 3]] } else { self.objects[a].rim(0.02) };
                let r = if round { self.objects[a].half()[0] } else { self.objects[a].round() };
                for p in points {
                    let at = self.objects[a].world(p);
                    let l = self.objects[b].local(at);
                    let d = self.objects[b].distance(l);
                    if d >= r {
                        continue;
                    }
                    let n = turned(self.objects[b].rot, gradient(|q| self.objects[b].distance(q), l));
                    let (ra, rb) = (sub(at, self.objects[a].pos), sub(at, self.objects[b].pos));
                    let closing = dot(sub(self.objects[b].moved(rb), self.objects[a].moved(ra)), n);
                    let j = (closing + EASE * dt).clamp(0.0, r - d) / (self.objects[a].give(ra, n) + self.objects[b].give(rb, n));
                    self.objects[a].push(ra, scale(n, j));
                    self.objects[b].push(rb, scale(n, -j));
                }
            }
        }
        let mut fastest = 0.0f64;
        for o in self.objects.iter_mut() {
            o.vel = scale(sub(o.pos, o.was.0), 1.0 / dt);
            let (q, p) = (o.rot, o.was.1);
            // The turn since the start of the substep: q times the inverse of p.
            let d = [
                q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3],
                -q[0] * p[1] + q[1] * p[0] - q[2] * p[3] + q[3] * p[2],
                -q[0] * p[2] + q[1] * p[3] + q[2] * p[0] - q[3] * p[1],
                -q[0] * p[3] - q[1] * p[2] + q[2] * p[1] + q[3] * p[0],
            ];
            o.spin = scale([d[1], d[2], d[3]], 2.0 * d[0].signum() / dt);
            let v = norm(o.vel);
            if v > VMAX {
                o.vel = scale(o.vel, VMAX / v);
            }
            fastest = fastest.max(v.min(VMAX));
        }
        fastest
    }

    /// Something swelling in a pocket stops where the leather is stretched as far as it goes.
    pub(super) fn feel_objects(&mut self) {
        for k in 0..self.objects.len() {
            if self.objects[k].grow < 1.0 && !self.objects[k].stuck && self.strain_round(&self.objects[k]) > FULL {
                self.objects[k].stuck = true;
            }
        }
    }

    /// Stretch of the worst tenth of the leather round an object.
    fn strain_round(&self, o: &Obj) -> f64 {
        let near = (o.reach() + 0.01).powi(2);
        let close = |i: usize| {
            let d = sub(self.x[i], o.pos);
            dot(d, d) < near
        };
        percentile(self.springs.iter().filter(|s| close(s.a)).map(|s| norm(sub(self.x[s.b], self.x[s.a])) / s.rest - 1.0).collect(), 0.9).unwrap_or(0.0)
    }

    /// The leather tore round something swelling inside it: that is all the room there is.
    pub(super) fn stop_growing(&mut self) {
        for o in self.objects.iter_mut().filter(|o| o.grow < 1.0) {
            o.grow *= 0.9;
            o.stuck = true;
        }
    }

    // ---------- putting something inside ----------

    /// How far from `a` along the unit way `d` the leather is, up to `far` (m). A window cut in a
    /// wall is still part of the wall: a card behind it is in the pocket.
    fn ray(&self, a: P3, d: P3, far: f64) -> Option<(f64, usize)> {
        let b = add(a, scale(d, far));
        let mut best: Option<(f64, usize)> = None;
        for (k, t) in self.tris.iter().enumerate() {
            if let Some(s) = segment_hits(a, b, t.map(|i| self.x[i])) {
                if best.map_or(true, |x| s * far < x.0) {
                    best = Some((s * far, k));
                }
            }
        }
        for (k, ring) in &self.windows {
            let mid = scale(ring.iter().fold([0.0; 3], |m, &i| add(m, self.x[i])), 1.0 / ring.len() as f64);
            for (j, &i) in ring.iter().enumerate() {
                if let Some(s) = segment_hits(a, b, [mid, self.x[i], self.x[ring[(j + 1) % ring.len()]]]) {
                    if best.map_or(true, |x| s * far < x.0) {
                        best = Some((s * far, *k));
                    }
                }
            }
        }
        best
    }

    /// The space behind triangle `k`: between it and the next layer that way.
    fn gaps_at(&self, k: usize) -> Vec<Gap> {
        let t = self.tris[k];
        let p = t.map(|i| self.x[i]);
        let c = scale(add(add(p[0], p[1]), p[2]), 1.0 / 3.0);
        let (e1, e2) = (sub(p[1], p[0]), sub(p[2], p[0]));
        let n = unit(cross(e1, e2));
        // The pattern's own x across the leather, so a card goes in square to the pocket.
        let (r1, r2) = (self.rest2d[t[1]] - self.rest2d[t[0]], self.rest2d[t[2]] - self.rest2d[t[0]]);
        let det = r1.x * r2.y - r2.x * r1.y;
        if det.abs() < 1e-9 {
            return vec![];
        }
        let u = sub(scale(e1, r2.y / det), scale(e2, r1.y / det));
        let u = unit(sub(u, scale(n, dot(u, n))));
        [1.0, -1.0].into_iter().filter_map(|s| {
            let d = scale(n, s);
            let (l, _) = self.ray(add(c, scale(d, 0.0002)), d, 0.4)?;
            Some(Gap { mid: add(c, scale(d, l / 2.0)), n: d, u, w: cross(d, u), wide: l })
        }).collect()
    }

    /// Share of a flat patch (half sizes `hu`, `hw`) with leather on both sides of it.
    fn covered(&self, g: &Gap, mid: P3, hu: f64, hw: f64, n: usize) -> f64 {
        let far = g.wide + 0.03;
        let mut hits = 0;
        for a in 0..n {
            for b in 0..n {
                let at = |k: usize| 0.94 * (2.0 * k as f64 / (n - 1) as f64 - 1.0);
                let p = add(mid, add(scale(g.u, hu * at(a)), scale(g.w, hw * at(b))));
                if self.ray(p, g.n, far).is_some() && self.ray(p, scale(g.n, -1.0), far).is_some() {
                    hits += 1;
                }
            }
        }
        hits as f64 / (n * n) as f64
    }

    /// How far from `at` (the middle of a card lying across `n`) its slot goes along `d`, up to the
    /// stitching or a wall of leather. `half` and `beside` are the card's half sizes along `d` and `e`.
    fn slot_end(&self, at: P3, n: P3, d: P3, half: f64, e: P3, beside: f64) -> Option<f64> {
        let far = half + 0.06;
        let stitches = self.welds.iter().filter(|w| w.seam).filter_map(|w| {
            let p = sub(scale(add(w.a.pos(&self.x), w.b.pos(&self.x)), 0.5), at);
            let s = dot(p, d);
            (dot(p, n).abs() < 0.008 && dot(p, e).abs() < 0.6 * beside && s > 0.3 * half && s < far).then_some(s)
        }).reduce(f64::min);
        // (Leather that turns across the way, not a wall the card leans on.)
        let wall = self.ray(at, d, far).filter(|&(l, t)| {
            let p = self.tris[t].map(|i| self.x[i]);
            l > 0.5 * half && dot(unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))), d).abs() > 0.6
        }).map(|(l, t)| l - self.half_t[self.tris[t][0]]);
        stitches.into_iter().chain(wall).reduce(f64::min)
    }

    /// Where a card (half sizes `hu`, `hw`) near `mid` comes to rest in its slot: midway between two
    /// rows of stitching, or clear of one.
    fn between_stitches(&self, g: &Gap, mut mid: P3, hu: f64, hw: f64) -> P3 {
        for (d, half, e, beside) in [(g.w, hw, g.u, hu), (g.u, hu, g.w, hw), (g.w, hw, g.u, hu)] {
            let end = |way: f64| self.slot_end(mid, g.n, scale(d, way), half, e, beside);
            let shift = match (end(-1.0), end(1.0)) {
                (Some(lo), Some(hi)) => (hi - lo) / 2.0,
                (Some(lo), None) => (half + 0.001 - lo).max(0.0),
                (None, Some(hi)) => -(half + 0.001 - hi).max(0.0),
                _ => 0.0,
            };
            mid = add(mid, scale(d, shift));
        }
        mid
    }

    /// Put a thing inside: in the pocket behind `vertex`, or where it fits best. It goes in flat to
    /// the leather and swells to its thickness, so it opens the pocket instead of falling on it.
    pub fn put_in(&mut self, mut spec: ObjectSpec, vertex: Option<usize>) -> Result<(), String> {
        if self.hanging.is_some() {
            return Err("This view moves the bag as one body. Use Detailed quality to put things inside.".into());
        }
        // Its thickness, and the two ways it can lie: (axis across, axis along u, axis along w, half sizes).
        let (thick, ways): (f64, Vec<(usize, usize, usize, f64, f64)>) = match spec.shape {
            Shape::Box { size } => {
                let t = (0..3).min_by(|&a, &b| size[a].total_cmp(&size[b])).unwrap();
                let (a, b) = ((t + 1) % 3, (t + 2) % 3);
                (size[t] / 1000.0, vec![(t, a, b, size[a] / 2000.0, size[b] / 2000.0), (t, b, a, size[b] / 2000.0, size[a] / 2000.0)])
            }
            Shape::Sphere { radius } => (radius / 500.0, vec![(2, 0, 1, radius / 1000.0, radius / 1000.0)]),
            Shape::Cylinder { radius, height } => (radius / 500.0, vec![(0, 1, 2, radius / 1000.0, height / 2000.0), (0, 2, 1, height / 2000.0, radius / 1000.0)]),
        };
        let card = matches!(spec.shape, Shape::Box { .. }) && thick < 0.006;
        let mut gaps: Vec<Gap> = Vec::new();
        match vertex.filter(|&v| v < self.x.len()) {
            Some(v) => {
                for (k, _) in self.tris.iter().enumerate().filter(|(_, t)| t.contains(&v)).take(3) {
                    gaps.extend(self.gaps_at(k));
                }
            }
            None => {
                let step = (self.tris.len() / 60).max(1);
                for k in (step / 2..self.tris.len()).step_by(step) {
                    gaps.extend(self.gaps_at(k));
                }
            }
        }
        // Between two layers glued or stitched all over there is no pocket; nor is there under the
        // piece. Score each place by how much of the thing the leather covers, then by its room.
        let roomy = |g: &Gap| (g.wide / (thick + 0.003)).min(1.0);
        let mut found: Vec<(f64, Gap, usize)> = Vec::new();
        for g in &gaps {
            for (k, way) in ways.iter().enumerate() {
                found.push((self.covered(g, g.mid, way.3, way.4, 4) + 0.35 * roomy(g), *g, k));
            }
        }
        found.sort_by(|a, b| b.0.total_cmp(&a.0));
        found.truncate(4);
        let mut best: Option<(f64, Gap, usize, P3)> = None;
        let mut most = 0.0f64;
        for (_, g, k) in &found {
            let way = ways[*k];
            // Slide it about in the pocket: the middle of where it is covered best.
            let mut top = 0.0;
            let mut spots: Vec<P3> = vec![];
            let reach = |h: f64| h.max(0.03);
            for a in -4i32..=4 {
                for b in -4i32..=4 {
                    let at = add(g.mid, add(scale(g.u, reach(way.3) * a as f64 * 0.4), scale(g.w, reach(way.4) * b as f64 * 0.4)));
                    let c = self.covered(g, at, way.3, way.4, 4);
                    if c > top + 0.01 {
                        top = c;
                        spots.clear();
                    }
                    if c > top - 0.01 && c > 0.0 {
                        spots.push(at);
                    }
                }
            }
            if spots.is_empty() {
                continue;
            }
            most = most.max(top);
            let mut mean = scale(spots.iter().fold([0.0; 3], |a, p| add(a, *p)), 1.0 / spots.len() as f64);
            if card {
                mean = self.between_stitches(g, mean, way.3, way.4);
                top = self.covered(g, mean, way.3, way.4, 6);
            }
            // A bottle stands up in a bag; a book stands on its long edge.
            let up = (if matches!(spec.shape, Shape::Cylinder { .. }) == (way.4 > way.3) { g.w } else { g.u })[2].abs();
            let score = top + 0.35 * roomy(g) + 0.05 * up;
            if best.as_ref().map_or(true, |b| score > b.0) {
                best = Some((score, *g, *k, mean));
            }
        }
        let Some((_, g, k, mut mid)) = best else {
            return Err("There is no pocket there to put it in.".into());
        };
        if most < 0.4 {
            return Err(format!("{}: too big to go in there.", if spec.name.is_empty() { "It" } else { &spec.name }));
        }
        let (t, a, b, hu, hw) = ways[k];
        // Square in the middle of a pocket near its own size; clear of the walls in a bigger one.
        for _ in 0..2 {
            for (d, half, e, wide) in [(g.u, hu, g.w, hw), (g.w, hw, g.u, hu)] {
                let open = |s: f64, l: f64| {
                    let p = add(mid, add(scale(d, s), scale(e, wide * l)));
                    self.ray(p, g.n, g.wide + 0.03).is_some() && self.ray(p, scale(g.n, -1.0), g.wide + 0.03).is_some()
                };
                // (The longest of three lines, so a thumb notch does not count as the end.)
                let far = |way: f64| [0.0, -0.7, 0.7].map(|l| (1..=((2.0 * half + 0.06) / 0.001) as usize).map(|k| k as f64 * 0.001).take_while(|&s| open(way * s, l)).last().unwrap_or(0.0)).into_iter().fold(0.0, f64::max);
                let (lo, hi) = (far(-1.0), far(1.0));
                let need = half + 0.012;
                let shift = if lo + hi < 2.0 * need { (hi - lo) / 2.0 } else { (need - lo).max(0.0) - (need - hi).max(0.0) };
                mid = add(mid, scale(d, shift));
            }
        }
        if card {
            mid = self.between_stitches(&g, mid, hu, hw);
        }
        // Its own axes in the world: thickness across the gap, right handed.
        let mut cols = [[0.0; 3]; 3];
        (cols[t], cols[a], cols[b]) = (g.n, g.u, g.w);
        if dot(cross(cols[0], cols[1]), cols[2]) < 0.0 {
            cols[t] = scale(cols[t], -1.0);
        }
        spec.rot = quaternion(cols);
        // Back to the middle of the pocket where it ended up.
        if let (Some(f), Some(r)) = (self.ray(mid, g.n, 0.5), self.ray(mid, scale(g.n, -1.0), 0.5)) {
            mid = add(mid, scale(g.n, (f.0 - r.0) / 2.0));
        }
        spec.pos = scale(mid, 1000.0);
        let mut o = Obj::new(spec);
        (o.axis, o.inside, o.ease) = (t, true, GROW_S + 0.4);
        if g.wide > thick + 0.006 {
            // Room to spare: lower it until it is nearly standing on the bottom.
            // (Also when an edge of it would come through between the leather's points.)
            let out = |o: &Obj| o.rim(0.03).iter().filter(|p| {
                let (a, b) = (o.pos, o.world(scale(**p, 1.0 + 0.004 / norm(**p).max(0.004))));
                self.tris.iter().any(|t| segment_hits(a, b, t.map(|i| self.x[i])).is_some())
            }).count();
            let before = out(&o);
            for _ in 0..200 {
                o.pos[2] -= 0.004;
                let low = o.rim(f64::INFINITY).iter().map(|p| o.world(*p)[2] - o.round()).fold(if o.rim(1.0).is_empty() { o.pos[2] - o.half()[0] } else { f64::INFINITY }, f64::min);
                if low < 0.002 || out(&o) > before || self.x.iter().zip(&self.half_t).any(|(p, r)| o.distance(o.local(*p)) < r + SKIN) {
                    o.pos[2] += 0.004;
                    break;
                }
            }
            o.spec.pos = scale(o.pos, 1000.0);
        } else {
            o.grow = (0.3 * g.wide / thick).clamp(0.02, 0.9);
        }
        o.was = (o.pos, o.rot);
        self.objects.retain(|x| x.spec.id != o.spec.id);
        self.objects.push(o);
        self.wake();
        Ok(())
    }

    /// How each object fits in the leather round it.
    pub fn fits(&self) -> Vec<Fit> {
        self.objects.iter().map(|o| self.fit(o)).collect()
    }

    fn fit(&self, o: &Obj) -> Fit {
        let (h, name) = (o.half(), if o.spec.name.is_empty() { "It".to_string() } else { o.spec.name.clone() });
        // Its axes: thickness, width, length.
        let mut ax = [0usize, 1, 2];
        ax.sort_by(|&a, &b| h[a].total_cmp(&h[b]));
        let dir = ax.map(|a| { let mut e = [0.0; 3]; e[a] = 1.0; turned(o.rot, e) });
        let half = ax.map(|a| h[a]);
        const N: usize = 9;
        let far = 0.25;
        let half_t = |k: usize| self.half_t[self.tris[k][0]];
        // Where there is leather on either side of it. (A tablet leaning in a bag has open air over it.)
        let mut beside = [[false; N]; N];
        let mut room = vec![];
        let at = |k: usize| 0.96 * (2.0 * k as f64 / (N - 1) as f64 - 1.0);
        for a in 0..N {
            for b in 0..N {
                let p = add(o.pos, add(scale(dir[1], half[1] * at(a)), scale(dir[2], half[2] * at(b))));
                let (f, r) = (self.ray(p, dir[0], far), self.ray(p, scale(dir[0], -1.0), far));
                beside[a][b] = f.is_some() || r.is_some();
                if let (Some(f), Some(r)) = (f, r) {
                    // A round thing's own surface is nearer at its sides.
                    let own = if matches!(o.spec.shape, Shape::Box { .. }) { half[0] } else { half[0] * (1.0 - at(a).powi(2)).max(0.0).sqrt() };
                    room.push((f.0 - half_t(f.1) + r.0 - half_t(r.1) - 2.0 * own).max(0.0));
                }
            }
        }
        let inside = room.len() as f64 / (N * N) as f64;
        // Room sideways and lengthways, where there is leather at both ends.
        let across = |k: usize| -> Option<f64> {
            let other = 3 - k;
            let mut v = vec![];
            for b in 0..5 {
                let p = add(o.pos, scale(dir[other], half[other] * 0.8 * (b as f64 / 2.0 - 1.0)));
                if let (Some(f), Some(r)) = (self.ray(p, dir[k], half[k] + far), self.ray(p, scale(dir[k], -1.0), half[k] + far)) {
                    v.push((f.0 - half_t(f.1) + r.0 - half_t(r.1) - 2.0 * half[k]).max(0.0) * 1000.0);
                }
            }
            if v.len() < 2 { None } else { percentile(v, 0.0) }
        };
        // A card slot ends at its stitching, or where the leather folds round: how far apart those
        // are, less the card. Below zero it is too big for the slot.
        let thin = matches!(o.spec.shape, Shape::Box { .. }) && half[0] < 0.003;
        let slot = |k: usize| -> Option<f64> {
            let other = 3 - k;
            let end = |way: f64| self.slot_end(o.pos, dir[0], scale(dir[k], way), half[k], dir[other], half[other]);
            Some((end(1.0)? + end(-1.0)? - 2.0 * half[k]) * 1000.0)
        };
        let slots = if thin { [slot(1), slot(2)] } else { [None; 2] };
        let too_big = slots.iter().flatten().fold(0.0f64, |m, s| m.max(-s));
        // Rows at an end that are open to the air stick out.
        let bare = |long: bool, k: usize| (0..N).filter(|&j| if long { beside[j][k] } else { beside[k][j] }).count() * 2 < N;
        let out = |long: bool| -> f64 {
            let rows: Vec<bool> = (0..N).map(|k| bare(long, k)).collect();
            let ends = rows.iter().take_while(|b| **b).count().max(rows.iter().rev().take_while(|b| **b).count());
            ends as f64 / N as f64 * 2.0 * half[if long { 2 } else { 1 }]
        };
        let out_mm = if inside > 0.0 { out(true).max(out(false)) * 1000.0 } else { 0.0 };
        // Leather forced: pressed into the thing, stretched round it, or never opened wide enough.
        let near = (o.reach() + 0.03).powi(2);
        let close = |i: usize| { let d = sub(self.x[i], o.pos); dot(d, d) < near };
        let press = (0..self.x.len()).filter(|&i| close(i)).map(|i| self.half_t[i] - o.distance(o.local(self.x[i]))).fold(0.0, f64::max);
        let strain = self.strain_round(o);
        let full = Obj::new(o.spec.clone()).half()[ax[0]];
        let missing = if o.stuck { 2000.0 * (full - half[0]).max(0.0) } else { 0.0 };
        let over_mm = (missing + if press > 0.0015 { press * 1000.0 } else { 0.0 }).max(if too_big > 0.5 { too_big } else { 0.0 });
        let least = |a: Option<f64>, b: Option<f64>| a.into_iter().chain(b.map(|s| s.max(0.0))).reduce(f64::min);
        let spare_mm = [percentile(room, 0.1).map(|r| r * 1000.0), least(across(1), slots[0]), least(across(2), slots[1])];
        let mm = |v: f64| format!("{:.0} mm", v.max(1.0));
        let (verdict, message) = if inside < 0.12 {
            ("loose", if o.inside { format!("{name}: does not fit in there.") } else { format!("{name}: not inside.") })
        } else if too_big > 0.5 {
            ("tight", format!("{name}: does not fit, about {} too wide for the slot.", mm(too_big)))
        } else if missing > 0.5 {
            ("tight", format!("{name}: does not fit, about {} too thick.", mm(missing)))
        } else if over_mm > 0.0 || strain > TIGHT {
            ("tight", format!("{name}: tight fit, it stretches the leather."))
        } else if out_mm > 4.0 {
            let side = spare_mm[1].into_iter().chain(spare_mm[2]).reduce(f64::min).filter(|_| thin);
            ("out", format!("{name}: fits{}, sticks out {}.", side.map_or(String::new(), |s| format!(", {} to spare at the sides", mm(s))), mm(out_mm)))
        } else {
            let side = spare_mm[1].into_iter().chain(spare_mm[2]).fold(f64::INFINITY, f64::min);
            ("fits", if side < 1.0 { format!("{name}: fits snugly.") } else if side == f64::INFINITY { format!("{name}: fits.") } else if side < 60.0 { format!("{name}: fits, {} to spare at the sides.", mm(side)) } else { format!("{name}: fits with room to spare.") })
        };
        Fit { id: o.spec.id.clone(), name: o.spec.name.clone(), verdict: verdict.into(), spare_mm, out_mm, over_mm, message }
    }

    // ---------- sitting ----------

    /// How it sits now: standing, leaning, slumped or over, and how far it can be tipped.
    pub fn sit(&self) -> Sit {
        let n = self.x.len();
        let height = |x: &[P3], i: &dyn Fn(usize) -> bool| (0..n).filter(|&k| i(k)).map(|k| x[k][2]).fold(0.0f64, f64::max);
        let wall = |k: usize| self.standing[self.piece_of[k] as usize];
        let arranged = (0..n).any(wall);
        let tall = height(&self.x, &|k| !arranged || wall(k));
        let mut s = Sit { height_mm: tall * 1000.0, ..Default::default() };
        // Its weight over the ground it stands on.
        let (mut m, mut c) = (0.0, [0.0; 3]);
        for (p, w) in self.x.iter().zip(&self.mass).chain(self.objects.iter().map(|o| (&o.pos, &o.mass))) {
            m += w;
            c = add(c, scale(*p, *w));
        }
        let c = scale(c, 1.0 / m.max(1e-12));
        let feet: Vec<Vec2> = (0..n).filter(|&i| self.supported[i] || self.x[i][2] < self.half_t[i] + 0.0008).map(|i| v(self.x[i][0], self.x[i][1])).collect();
        let base = hull(feet);
        let mut room = f64::INFINITY;
        for k in 0..base.len() {
            let (a, b) = (base[k], base[(k + 1) % base.len()]);
            let e = b - a;
            room = room.min((e.x * (c[1] - a.y) - e.y * (c[0] - a.x)) / e.len().max(1e-9));
        }
        s.tips_at_deg = if base.len() >= 3 { room.atan2(c[2].max(1e-4)).to_degrees().max(0.0) } else { 0.0 };
        if let Some(m) = self.worn_note() {
            s.verdict = "worn".into();
            s.message = m;
            return s;
        }
        if !self.pins.is_empty() || !self.holds.is_empty() || self.drag.is_some() {
            s.verdict = "held".into();
            s.message = "Held in place. Let go to see how it sits.".into();
            return s;
        }
        if !arranged {
            s.verdict = "lies".into();
            s.message = if tall > 0.015 { format!("Sits {:.0} mm high.", s.height_mm) } else { "Lies flat.".into() };
            return s;
        }
        // The way its walls point, against how they were set up.
        let walls: Vec<usize> = (0..n).filter(|&k| wall(k)).collect();
        let zmid = walls.iter().map(|&i| self.start[i][2]).sum::<f64>() / walls.len() as f64;
        let mean = |hi: bool| {
            let sel: Vec<usize> = walls.iter().copied().filter(|&i| (self.start[i][2] > zmid) == hi).collect();
            sel.iter().fold([0.0; 3], |a, &i| add(a, scale(self.x[i], 1.0 / sel.len().max(1) as f64)))
        };
        let up = unit(sub(mean(true), mean(false)));
        s.lean_deg = up[2].clamp(-1.0, 1.0).acos().to_degrees();
        let kept = tall / height(&self.start, &wall).max(1e-6);
        let tip = s.tips_at_deg;
        let (verdict, message) = if s.lean_deg > 45.0 {
            ("falls", "Falls over.".to_string())
        } else if kept < 0.75 {
            ("slumps", format!("Slumps to {:.0}% of its height. Try firmer or thicker leather.", kept * 100.0))
        } else if s.lean_deg > 8.0 {
            ("leans", format!("Leans {:.0}°.", s.lean_deg))
        } else {
            ("stands", if tip >= 5.0 { format!("Stands on its own. Tips over past {tip:.0}°.") } else { "Stands, but only just.".into() })
        };
        (s.verdict, s.message) = (verdict.into(), message);
        s
    }
}

/// The convex outline of a set of points, anticlockwise.
fn hull(mut p: Vec<Vec2>) -> Vec<Vec2> {
    p.sort_by(|a, b| a.x.total_cmp(&b.x).then(a.y.total_cmp(&b.y)));
    if p.len() < 3 {
        return p;
    }
    let turn = |a: Vec2, b: Vec2, c: Vec2| (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    let half = |it: &mut dyn Iterator<Item = &Vec2>| {
        let mut h: Vec<Vec2> = vec![];
        for q in it {
            while h.len() >= 2 && turn(h[h.len() - 2], h[h.len() - 1], *q) <= 0.0 {
                h.pop();
            }
            h.push(*q);
        }
        h.pop();
        h
    };
    let mut out = half(&mut p.iter());
    out.extend(half(&mut p.iter().rev()));
    out
}

/// The rims of the openings inside each piece: a triangle beside each, and its points in order.
pub(super) fn windows(tris: &[[usize; 3]], rest: &[Vec2], piece_of: &[u32]) -> Vec<(usize, Vec<usize>)> {
    use std::collections::BTreeMap;
    let sides = |t: &[usize; 3]| [(t[0], t[1]), (t[1], t[2]), (t[2], t[0])];
    let all: std::collections::HashSet<(usize, usize)> = tris.iter().flat_map(|t| sides(t)).collect();
    // Edges with leather on one side only, each leading to the next.
    let mut next: BTreeMap<usize, (usize, usize)> = BTreeMap::new();
    for (k, t) in tris.iter().enumerate() {
        for (a, b) in sides(t).into_iter().filter(|&(a, b)| !all.contains(&(b, a))) {
            next.insert(a, (b, k));
        }
    }
    let mut rims: BTreeMap<u32, Vec<(f64, usize, Vec<usize>)>> = BTreeMap::new();
    while let Some((&first, &(_, k))) = next.iter().next() {
        let (mut ring, mut at) = (vec![], first);
        while let Some((b, _)) = next.remove(&at) {
            ring.push(at);
            at = b;
        }
        if at == first && ring.len() > 2 {
            let area = (0..ring.len()).map(|i| { let (p, q) = (rest[ring[i]], rest[ring[(i + 1) % ring.len()]]); p.x * q.y - q.x * p.y }).sum::<f64>().abs();
            rims.entry(piece_of[first] as u32).or_default().push((area, k, ring));
        }
    }
    // The largest rim of a piece is its own outline.
    rims.into_values().flat_map(|mut v| {
        v.sort_by(|a, b| b.0.total_cmp(&a.0));
        v.into_iter().skip(1).map(|(_, k, ring)| (k, ring))
    }).collect()
}

/// The unit quaternion (w, x, y, z) whose turn takes the axes to `cols` (right handed, unit).
fn quaternion(c: [P3; 3]) -> [f64; 4] {
    let (m00, m11, m22) = (c[0][0], c[1][1], c[2][2]);
    let q = [1.0 + m00 + m11 + m22, 1.0 + m00 - m11 - m22, 1.0 - m00 + m11 - m22, 1.0 - m00 - m11 + m22];
    let k = (0..4).max_by(|&a, &b| q[a].total_cmp(&q[b])).unwrap();
    let r = q[k].max(1e-12).sqrt() * 2.0;
    let (a, b, d) = (c[1][2] - c[2][1], c[2][0] - c[0][2], c[0][1] - c[1][0]);
    let (e, f, g) = (c[0][1] + c[1][0], c[2][0] + c[0][2], c[1][2] + c[2][1]);
    match k {
        0 => [r / 4.0, a / r, b / r, d / r],
        1 => [a / r, r / 4.0, e / r, f / r],
        2 => [b / r, e / r, r / 4.0, g / r],
        _ => [d / r, f / r, g / r, r / 4.0],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::templates::by_id;

    fn made(id: &str) -> Sim {
        let mut s = Sim::new(&by_id(id).unwrap(), SimSpec { resolution: 300, ..Default::default() }).unwrap();
        s.step(180);
        s
    }

    fn a_box(name: &str, size: [f64; 3], grams: f64) -> ObjectSpec {
        ObjectSpec { id: name.into(), name: name.into(), shape: Shape::Box { size }, grams, pos: [0.0; 3], rot: upright(), corner_mm: 10.0 }
    }

    fn put(id: &str, o: ObjectSpec) -> (Sim, Fit) {
        let mut s = made(id);
        s.put_in(o, None).unwrap();
        s.step(270);
        let f = s.fits().remove(0);
        eprintln!("{id}: {f:?}, settled {}, undone {}", s.settled, s.recoveries);
        (s, f)
    }

    #[test]
    fn a_phone_fits_its_sleeve_and_a_brick_does_not() {
        // Drawn to be wet-moulded round it: it goes in, tightly.
        let (_, f) = put("phone-sleeve", a_box("Phone", [72.0, 148.0, 8.0], 190.0));
        assert!(f.verdict == "fits" || f.verdict == "tight" && f.over_mm == 0.0, "{f:?}");
        let (_, f) = put("phone-sleeve", a_box("Brick", [72.0, 148.0, 45.0], 500.0));
        assert!(f.verdict == "tight" && f.over_mm > 10.0, "{f:?}");
    }

    #[test]
    fn a_tablet_goes_in_the_tote_not_the_card_wallet() {
        let (_, f) = put("tote", a_box("Tablet", [180.0, 250.0, 7.0], 480.0));
        assert_eq!(f.verdict, "fits", "{f:?}");
        assert!(made("card-sleeve").put_in(a_box("Tablet", [180.0, 250.0, 7.0], 480.0), None).is_err());
    }

    #[test]
    fn cards_fit_a_card_sleeve() {
        let (_, f) = put("card-sleeve", a_box("Cards", [86.0, 54.0, 3.0], 20.0));
        assert!(f.verdict == "fits" || f.verdict == "out" && f.out_mm < 15.0, "{f:?}");
    }

    #[test]
    fn a_card_measures_the_slot_between_its_stitches() {
        let card = || a_box("Card", [85.6, 54.0, 0.8], 5.0);
        // 100 mm wide, stitched up both sides.
        let base = by_id("card-wallet").unwrap();
        let c = crate::compute::compute(&base);
        let xs: Vec<f64> = c.pieces[0].stitch_runs.iter().flat_map(|s| s.holes.iter().map(|h| h.x)).collect();
        let slot = xs.iter().copied().fold(f64::MIN, f64::max) - xs.iter().copied().fold(f64::MAX, f64::min);
        let (_, f) = put("card-wallet", card());
        let spare = f.spare_mm[2].unwrap();
        assert!((spare - (slot - 85.6)).abs() < 1.5, "slot {slot:.1}: {f:?}");
        assert!(f.verdict == "fits", "{f:?}");
        // The same wallet made too narrow for it.
        let mut p = base.clone();
        let k = 86.0 / 100.0;
        for vx in p.pieces[0].vertices.iter_mut() {
            vx.x *= k;
        }
        let mut s = Sim::new(&p, SimSpec { resolution: 300, ..Default::default() }).unwrap();
        s.step(180);
        s.put_in(card(), None).unwrap();
        s.step(270);
        let f = s.fits().remove(0);
        eprintln!("narrow: {f:?}");
        assert!(f.verdict == "tight" && f.message.contains("too wide"), "{f:?}");
    }

    #[test]
    fn card_slots_of_the_templates_take_a_card() {
        for id in ["card-sleeve", "card-holder", "front-pocket-wallet", "bifold", "trifold", "long-wallet"] {
            if by_id(id).is_some() {
                let (_, f) = put(id, a_box("Card", [85.6, 54.0, 0.8], 5.0));
                assert!(f.verdict == "fits" || f.verdict == "out", "{id}: {f:?}");
            } else {
                panic!("no template {id}");
            }
        }
    }

    #[test]
    fn a_card_goes_in_the_slot_behind_the_piece_picked() {
        for id in ["card-holder", "bifold", "front-pocket-wallet"] {
            let p = by_id(id).unwrap();
            let c = crate::compute::compute(&p);
            // (A piece about the size of a card slot, as in the app; a whole liner has several.)
            for (pc, cp) in p.pieces.iter().zip(&c.pieces).filter(|(_, c)| c.bounds.width().max(c.bounds.height()) < 130.0) {
                let mut s = made(id);
                let v = s.vertex_at(&pc.id, cp.bounds.center());
                if s.put_in(a_box("Card", [85.6, 54.0, 0.8], 5.0), v).is_err() {
                    eprintln!("{id} {}: no slot", pc.name);
                    continue;
                }
                s.step(270);
                let f = s.fits().remove(0);
                eprintln!("{id} {} {:.0}x{:.0}: {} {:?} {:?}", pc.name, cp.bounds.width(), cp.bounds.height(), f.message, f.spare_mm, s.objects[0].pos.map(|v| (v * 1000.0).round()));
                assert!(f.verdict == "fits" || f.verdict == "out", "{id} {}: {f:?}", pc.name);
            }
        }
    }

    #[test]
    fn a_window_does_not_change_what_fits() {
        for (id, hu, hw) in [("card-wallet", 30.0, 14.0), ("card-sleeve", 32.0, 17.0)] {
            let mut p = by_id(id).unwrap();
            let c = crate::compute::compute(&p).pieces[0].bounds.center();
            let at = if id == "card-wallet" { crate::geom::v(c.x, 31.0) } else { c };
            let outline = (0..32).map(|k| std::f64::consts::TAU * k as f64 / 32.0).map(|a| {
                let f = |v: f64| v.signum() * v.abs().sqrt();
                crate::geom::v(hu * f(a.cos()), hw * f(a.sin()))
            }).collect();
            p.pieces[0].holes.push(crate::model::Hole { id: "w".into(), center: at, diameter_mm: 2.0 * hw, label: "Window".into(), length_mm: 2.0 * hu, angle_deg: 0.0, outline });
            let mut s = Sim::new(&p, SimSpec { resolution: 300, ..Default::default() }).unwrap();
            s.step(180);
            assert_eq!(s.windows.len(), 1, "{id}");
            let cards = || a_box("Cards", [85.6, 54.0, 4.0], 25.0);
            s.put_in(cards(), None).unwrap();
            s.step(270);
            let (_, plain) = put(id, cards());
            let f = s.fits().remove(0);
            eprintln!("{id} with a window: {f:?}");
            assert_eq!(f.verdict, plain.verdict, "{id}: {f:?} but without the window {plain:?}");
        }
    }

    #[test]
    fn a_tablet_stands_on_the_bottom_of_a_tote_and_not_through_it() {
        let (s, _) = put("tote", a_box("Tablet", [175.0, 250.0, 7.0], 480.0));
        let o = &s.objects[0];
        let low = s.x.iter().map(|p| p[2]).fold(f64::INFINITY, f64::min);
        for p in o.rim(f64::INFINITY) {
            let z = o.world(p)[2] - o.round();
            assert!(z > low - 0.001, "a corner is {:.1} mm under the bag", (low - z) * 1000.0);
        }
        let through = o.rim(0.03).iter().filter(|p| s.tris.iter().any(|t| segment_hits(o.pos, o.world(**p), t.map(|i| s.x[i])).is_some())).count();
        assert!(through == 0, "{through} edge points are through the leather");
    }

    #[test]
    fn a_pose_stays_until_it_is_let_go() {
        let mut s = made("tote");
        let v = (0..s.x.len()).max_by(|&a, &b| s.x[a][2].total_cmp(&s.x[b][2])).unwrap();
        let to = add(s.x[v], [0.0, 0.0, 0.15]);
        for _ in 0..120 {
            s.drag(Some(v), scale(to, 1000.0), 15.0).unwrap();
            s.step(1);
        }
        s.drag(None, [0.0; 3], 15.0).unwrap();
        s.hold("h", v, 15.0).unwrap();
        let held = s.x[v];
        s.step(180);
        let slip = norm(sub(s.x[v], held)) * 1000.0;
        assert!(slip < 6.0, "slipped {slip:.1} mm");
        assert_eq!(s.sit().verdict, "held");
        s.let_go();
        s.step(360);
        let sit = s.sit();
        eprintln!("{sit:?}");
        eprintln!("first {:.3}, held {:.3}, after {:.3}", to[2] - 0.15, held[2], s.x[v][2]);
        assert!((s.x[v][2] - (to[2] - 0.15)).abs() < 0.04, "did not come back down");
        assert_eq!(sit.verdict, "stands", "{sit:?}");
    }

    #[test]
    fn a_thing_set_down_on_its_corner_falls_flat() {
        let mut p = crate::templates::blank();
        p.pieces = vec![crate::generators::panel("mat", "Mat", "m1", 300.0, 300.0)];
        let mut s = Sim::new(&p, SimSpec { resolution: 200, ..Default::default() }).unwrap();
        let mut o = a_box("Book", [120.0, 80.0, 20.0], 300.0);
        o.pos = [170.0, 170.0, 90.0];
        o.rot = [0.924, 0.383, 0.0, 0.0];
        s.add_object(o);
        s.step(360);
        let z = s.objects()[0].1[2];
        eprintln!("book rests at {z:.1} mm, settled {}", s.settled);
        assert!((z - 12.0).abs() < 4.0, "{z}");
    }
}
