//! The mannequin: a body built from tape measurements, for fitting clothing and armor and for
//! measuring bag straps. Millimetres, z up, feet on the floor, centred on the origin, facing -y
//! (the front of the 3D view), so the wearer's left is +x.
//!
//! The torso is a stack of ovals whose girths are the measurements; arms, legs, feet and hands are
//! chains of round cones. `sdf` is the distance to the skin (negative inside), used for contact in
//! the simulation, for the picture (`mesh`) and for the tape (`tape`), so all three agree.

use crate::generators::panel;
use crate::geom::{v, Rect, Vec2};
use crate::model::{Body, BodyPart, Carry, Edge, EdgeKind, Face, Hole, Piece, Place};
use rayon::prelude::*;
use serde::Serialize;
use std::f64::consts::PI;
use std::sync::{Arc, Mutex};

pub type P3 = [f64; 3];

fn add(a: P3, b: P3) -> P3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
fn sub(a: P3, b: P3) -> P3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn mul(a: P3, s: f64) -> P3 {
    [a[0] * s, a[1] * s, a[2] * s]
}
fn dot(a: P3, b: P3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: P3, b: P3) -> P3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn len(a: P3) -> f64 {
    dot(a, a).sqrt()
}
fn unit(a: P3) -> P3 {
    mul(a, 1.0 / len(a).max(1e-12))
}
fn lerp(a: P3, b: P3, t: f64) -> P3 {
    add(a, mul(sub(b, a), t))
}

/// Sizes to start from: height, neck, shoulder width, chest, waist, hips, upper arm, forearm,
/// wrist, thigh, calf (mm). Round numbers near common size charts; every one can be changed.
const SIZES: &[(&str, &str, [f64; 11])] = &[
    ("women-s", "Women's small", [1620.0, 320.0, 360.0, 860.0, 680.0, 930.0, 265.0, 235.0, 150.0, 530.0, 345.0]),
    ("women-m", "Women's medium", [1650.0, 340.0, 375.0, 940.0, 760.0, 1010.0, 290.0, 250.0, 157.0, 570.0, 365.0]),
    ("women-l", "Women's large", [1670.0, 365.0, 390.0, 1050.0, 880.0, 1110.0, 330.0, 270.0, 167.0, 630.0, 395.0]),
    ("men-s", "Men's small", [1720.0, 370.0, 415.0, 930.0, 780.0, 940.0, 300.0, 265.0, 166.0, 530.0, 360.0]),
    ("men-m", "Men's medium", [1770.0, 390.0, 435.0, 1010.0, 870.0, 1010.0, 330.0, 285.0, 175.0, 570.0, 380.0]),
    ("men-l", "Men's large", [1810.0, 420.0, 455.0, 1120.0, 990.0, 1090.0, 365.0, 305.0, 185.0, 620.0, 405.0]),
    ("child-8", "Child, about 8", [1280.0, 275.0, 290.0, 640.0, 570.0, 690.0, 200.0, 190.0, 130.0, 390.0, 260.0]),
];

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BodySize {
    pub id: String,
    pub name: String,
    pub body: Body,
}

fn sized(id: &str, m: &[f64; 11]) -> Body {
    Body {
        size: id.into(), height_mm: m[0], neck_mm: m[1], shoulder_mm: m[2], chest_mm: m[3], waist_mm: m[4], hips_mm: m[5],
        upper_arm_mm: m[6], forearm_mm: m[7], wrist_mm: m[8], thigh_mm: m[9], calf_mm: m[10], carry: Carry::Beside,
    }
}

pub fn sizes() -> Vec<BodySize> {
    SIZES.iter().map(|(id, name, m)| BodySize { id: (*id).into(), name: (*name).into(), body: sized(id, m) }).collect()
}

impl Default for Body {
    fn default() -> Self {
        sized(SIZES[4].0, &SIZES[4].2)
    }
}

/// Which connected part of the body a distance is measured to.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Limb {
    Torso,
    Head,
    /// Side: +1 is the wearer's left.
    Arm(f64),
    Leg(f64),
}

/// One oval of the torso: height, half width, half depth, how far back its centre sits.
type Oval = [f64; 4];

/// The solid built from the measurements.
pub struct Solid {
    ovals: Vec<Oval>,
    arm: Vec<(P3, f64)>,
    leg: Vec<(P3, f64)>,
    foot: Vec<(P3, f64)>,
    head: (P3, P3),
    pub height: f64,
}

/// Perimeter of an ellipse (Ramanujan).
fn oval_girth(a: f64, b: f64) -> f64 {
    let h = ((a - b) / (a + b)).powi(2);
    PI * (a + b) * (1.0 + 3.0 * h / (10.0 + (4.0 - 3.0 * h).sqrt()))
}

fn smin(a: f64, b: f64, k: f64) -> f64 {
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.min(b) - h * h * k * 0.25
}

fn chain(pts: &[(P3, f64)], p: P3) -> f64 {
    let mut d = f64::INFINITY;
    for w in pts.windows(2) {
        let ab = sub(w[1].0, w[0].0);
        let t = (dot(sub(p, w[0].0), ab) / dot(ab, ab).max(1e-9)).clamp(0.0, 1.0);
        d = d.min(len(sub(p, lerp(w[0].0, w[1].0, t))) - (w[0].1 + (w[1].1 - w[0].1) * t));
    }
    d
}

impl Body {
    /// Every measurement within what a body can be, so a typing slip cannot break the solid.
    fn sane(&self) -> Body {
        let f = |x: f64, lo: f64, hi: f64, or: f64| if x.is_finite() && x > 0.0 { x.clamp(lo, hi) } else { or };
        let d = Body::default();
        Body {
            size: self.size.clone(),
            height_mm: f(self.height_mm, 600.0, 2400.0, d.height_mm),
            neck_mm: f(self.neck_mm, 150.0, 700.0, d.neck_mm),
            shoulder_mm: f(self.shoulder_mm, 150.0, 750.0, d.shoulder_mm),
            chest_mm: f(self.chest_mm, 350.0, 2200.0, d.chest_mm),
            waist_mm: f(self.waist_mm, 300.0, 2200.0, d.waist_mm),
            hips_mm: f(self.hips_mm, 350.0, 2200.0, d.hips_mm),
            upper_arm_mm: f(self.upper_arm_mm, 100.0, 800.0, d.upper_arm_mm),
            forearm_mm: f(self.forearm_mm, 90.0, 600.0, d.forearm_mm),
            wrist_mm: f(self.wrist_mm, 70.0, 400.0, d.wrist_mm),
            thigh_mm: f(self.thigh_mm, 150.0, 1200.0, d.thigh_mm),
            calf_mm: f(self.calf_mm, 120.0, 800.0, d.calf_mm),
            carry: self.carry,
        }
    }

    pub fn solid(&self) -> Solid {
        let b = self.sane();
        let h = b.height_mm;
        // (height, girth, depth over width, set back)
        let oval = |z: f64, girth: f64, ratio: f64, back: f64| -> Oval {
            let a = girth / oval_girth(1.0, ratio);
            [z * h, a, a * ratio, back * h]
        };
        let sh = b.shoulder_mm / 2.0;
        let hip = oval(0.52, b.hips_mm, 0.74, 0.004);
        let chest = oval(0.72, b.chest_mm, 0.74, 0.0);
        let ovals = vec![
            oval(0.462, b.hips_mm * 0.88, 0.74, 0.004),
            hip,
            oval(0.62, b.waist_mm, 0.76, 0.002),
            chest,
            [0.775 * h, (chest[1] * 0.97).min(sh * 0.98).max(sh * 0.8), chest[2] * 0.86, 0.006 * h],
            [0.813 * h, sh * 0.76, chest[2] * 0.62, 0.012 * h],
            oval(0.848, b.neck_mm * 1.16, 0.95, 0.010),
            oval(0.866, b.neck_mm, 0.98, 0.006),
            oval(0.905, b.neck_mm, 1.0, 0.0),
        ];
        // Arms hang a little way out, further when a bag hangs under one.
        let out = if b.carry == Carry::Beside { 20.0f64 } else { 44.0 }.to_radians();
        let ua = b.upper_arm_mm / (2.0 * PI);
        let (fa, wr) = (b.forearm_mm / (2.0 * PI), b.wrist_mm / (2.0 * PI));
        let joint = [sh - ua * 0.75, 0.012 * h, 0.818 * h - ua * 1.05];
        let along = [out.sin(), 0.0, -out.cos()];
        let at = |d: f64| add(joint, mul(along, d * h));
        let arm = vec![(at(0.0), ua * 1.1), (at(0.085), ua), (at(0.178), fa * 0.95), (at(0.215), fa), (at(0.325), wr), (at(0.345), wr * 1.02), (at(0.385), wr * 1.15), (at(0.425), wr * 0.75)];
        let (th, ca) = (b.thigh_mm / (2.0 * PI), b.calf_mm / (2.0 * PI));
        let x = (th + 4.0).max(hip[1] * 0.5);
        let leg = vec![
            ([x, 0.004 * h, 0.49 * h], th * 0.96),
            ([x, 0.004 * h, 0.43 * h], th),
            ([x * 0.98, 0.0, 0.36 * h], th * 0.86),
            ([x * 0.95, 0.0, 0.285 * h], ca * 1.02),
            ([x * 0.93, 0.006 * h, 0.21 * h], ca),
            ([x * 0.91, 0.01 * h, 0.12 * h], ca * 0.74),
            ([x * 0.9, 0.014 * h, 0.045 * h], ca * 0.62),
        ];
        let sole = 0.02 * h;
        let foot = vec![([x * 0.9, 0.03 * h, sole], sole), ([x * 0.95, -0.03 * h, sole], sole * 1.05), ([x, -0.095 * h, sole * 0.75], sole * 0.75)];
        Solid { ovals, arm, leg, foot, head: ([0.0, -0.006 * h, 0.937 * h], [0.045 * h, 0.056 * h, 0.0635 * h]), height: h }
    }
}

impl Solid {
    /// The torso's oval at a height: half width, half depth, centre, and the slope of each half.
    fn oval(&self, z: f64) -> [f64; 5] {
        let o = &self.ovals;
        let n = o.len();
        let z = z.clamp(o[0][0], o[n - 1][0]);
        let k = (1..n - 1).find(|&k| z < o[k][0]).unwrap_or(n - 1) - 1;
        let dz = o[k + 1][0] - o[k][0];
        let t = (z - o[k][0]) / dz;
        // Smooth and without overshoot (Fritsch-Carlson slopes).
        let slope = |i: usize, c: usize| -> f64 {
            if i == 0 || i == n - 1 {
                return 0.0;
            }
            let (l, r) = ((o[i][c] - o[i - 1][c]) / (o[i][0] - o[i - 1][0]), (o[i + 1][c] - o[i][c]) / (o[i + 1][0] - o[i][0]));
            if l * r <= 0.0 { 0.0 } else { 2.0 * l * r / (l + r) }
        };
        let ev = |c: usize| {
            let (m0, m1) = (slope(k, c) * dz, slope(k + 1, c) * dz);
            let (t2, t3) = (t * t, t * t * t);
            let y = (2.0 * t3 - 3.0 * t2 + 1.0) * o[k][c] + (t3 - 2.0 * t2 + t) * m0 + (3.0 * t2 - 2.0 * t3) * o[k + 1][c] + (t3 - t2) * m1;
            let d = ((6.0 * t2 - 6.0 * t) * o[k][c] + (3.0 * t2 - 4.0 * t + 1.0) * m0 + (6.0 * t - 6.0 * t2) * o[k + 1][c] + (3.0 * t2 - 2.0 * t) * m1) / dz;
            (y, d)
        };
        let (a, b, c) = (ev(1), ev(2), ev(3));
        [a.0, b.0, c.0, a.1, b.1]
    }

    fn torso(&self, p: P3) -> f64 {
        let [a, b, c, da, db] = self.oval(p[2]);
        let q = [p[0], p[1] - c];
        let k0 = (q[0] / a).hypot(q[1] / b);
        let k1 = (q[0] / (a * a)).hypot(q[1] / (b * b));
        let d = if k1 < 1e-9 { -a.min(b) } else { k0 * (k0 - 1.0) / k1 };
        // Sloping skin is nearer than it looks sideways on.
        let s = if k0 < 1e-9 { 0.0 } else { (da * (q[0] / a).powi(2) + db * (q[1] / b).powi(2)) / (k0 * k0) };
        let d = d / (1.0 + s * s).sqrt();
        let (lo, hi) = (self.ovals[0][0], self.ovals[self.ovals.len() - 1][0]);
        let over = (lo - p[2]).max(p[2] - hi);
        if over <= 0.0 { d.max(over) } else { d.max(0.0).hypot(over) }
    }

    fn head(&self, p: P3) -> f64 {
        let (c, r) = self.head;
        let q = sub(p, c);
        let k0 = len([q[0] / r[0], q[1] / r[1], q[2] / r[2]]);
        let k1 = len([q[0] / (r[0] * r[0]), q[1] / (r[1] * r[1]), q[2] / (r[2] * r[2])]);
        if k1 < 1e-9 { -r[0] } else { k0 * (k0 - 1.0) / k1 }
    }

    fn limb(&self, l: Limb, p: P3) -> f64 {
        match l {
            Limb::Torso => self.torso(p),
            Limb::Head => self.head(p),
            Limb::Arm(s) => chain(&self.arm, [p[0] * s, p[1], p[2]]),
            Limb::Leg(s) => chain(&self.leg, [p[0] * s, p[1], p[2]]),
        }
    }

    /// Distance to the skin (mm), negative inside.
    pub fn sdf(&self, p: P3) -> f64 {
        // Both sides are alike.
        let q = [p[0].abs(), p[1], p[2]];
        let leg = smin(chain(&self.leg, q), chain(&self.foot, q), 20.0);
        let trunk = smin(self.torso(q), chain(&self.arm, q), 30.0);
        smin(smin(trunk, leg, 24.0), self.head(q), 16.0)
    }

    pub fn normal(&self, p: P3) -> P3 {
        let e = 0.5;
        let f = |x: f64, y: f64, z: f64| self.sdf([p[0] + x, p[1] + y, p[2] + z]);
        unit([f(e, 0.0, 0.0) - f(-e, 0.0, 0.0), f(0.0, e, 0.0) - f(0.0, -e, 0.0), f(0.0, 0.0, e) - f(0.0, 0.0, -e)])
    }

    /// Where a part is: a point on its axis, the way down it, the way its middle faces.
    fn site(&self, part: BodyPart) -> (Limb, P3, P3, P3) {
        use BodyPart::*;
        let h = self.height;
        let down = [0.0, 0.0, -1.0];
        let (front, back) = ([0.0, -1.0, 0.0], [0.0, 1.0, 0.0]);
        let trunk = |z: f64, face: P3| (Limb::Torso, [0.0, self.oval(z * h)[2], z * h], down, face);
        let on = |pts: &[(P3, f64)], s: f64, i: usize, j: usize, t: f64, side: bool| {
            let m = |p: P3| [p[0] * s, p[1], p[2]];
            let axis = unit(sub(m(pts[j].0), m(pts[i].0)));
            let want = if side { [s, 0.0, 0.0] } else { front };
            (lerp(m(pts[i].0), m(pts[j].0), t), axis, unit(sub(want, mul(axis, dot(want, axis)))))
        };
        let arm = |s: f64, i: usize, j: usize, t: f64| {
            let (o, a, f) = on(&self.arm, s, i, j, t, true);
            (Limb::Arm(s), o, a, f)
        };
        let leg = |s: f64, i: usize, j: usize, t: f64| {
            let (o, a, f) = on(&self.leg, s, i, j, t, false);
            (Limb::Leg(s), o, a, f)
        };
        match part {
            Chest => trunk(0.72, front),
            Back => trunk(0.72, back),
            Waist => trunk(0.62, front),
            Hips => trunk(0.52, front),
            Neck => trunk(0.872, front),
            Head => (Limb::Head, add(self.head.0, [0.0, 0.0, 0.012 * h]), down, front),
            LeftShoulder => arm(1.0, 0, 1, 0.2),
            RightShoulder => arm(-1.0, 0, 1, 0.2),
            LeftUpperArm => arm(1.0, 1, 2, 0.1),
            RightUpperArm => arm(-1.0, 1, 2, 0.1),
            LeftForearm => arm(1.0, 3, 4, 0.4),
            RightForearm => arm(-1.0, 3, 4, 0.4),
            LeftThigh => leg(1.0, 1, 3, 0.45),
            RightThigh => leg(-1.0, 1, 3, 0.45),
            LeftShin => leg(1.0, 3, 6, 0.45),
            RightShin => leg(-1.0, 3, 6, 0.45),
        }
    }

    /// The path a tape takes round a part, `s` mm down from its middle and `off` mm out from the
    /// skin: closed, starting opposite the way it faces, straight across hollows.
    fn ring(&self, part: BodyPart, s: f64, off: f64) -> (Vec<P3>, P3) {
        let (limb, o, down, face) = self.site(part);
        let o = add(o, mul(down, s));
        let across = cross(face, down);
        let n = 72;
        let raw: Vec<Vec2> = (0..n)
            .map(|k| {
                let th = -PI + 2.0 * PI * k as f64 / n as f64;
                let dir = add(mul(face, th.cos()), mul(across, th.sin()));
                let (mut lo, mut hi) = (0.0, 600.0);
                for _ in 0..22 {
                    let m = (lo + hi) / 2.0;
                    if self.limb(limb, add(o, mul(dir, m))) < 0.0 { lo = m } else { hi = m }
                }
                v(th.cos() * (lo + off), th.sin() * (lo + off))
            })
            .collect();
        let hull = hull(raw);
        // Start at the back of the loop.
        let start = (0..hull.len()).min_by(|&a, &b| hull[a].y.atan2(hull[a].x).total_cmp(&hull[b].y.atan2(hull[b].x))).unwrap_or(0);
        let pts = (0..hull.len()).map(|k| hull[(start + k) % hull.len()]).map(|q| add(o, add(mul(face, q.x), mul(across, q.y)))).collect();
        (pts, o)
    }

    /// What a tape reads round a part, `s` mm further down than its middle.
    pub fn tape(&self, part: BodyPart, s: f64) -> f64 {
        let (p, _) = self.ring(part, s, 0.0);
        (0..p.len()).map(|k| len(sub(p[(k + 1) % p.len()], p[k]))).sum()
    }

    /// How high the middle of a part is (mm).
    pub fn level(&self, part: BodyPart) -> f64 {
        self.site(part).1[2]
    }

    /// Lines a piece follows round a part, one for every `ds` down it. Each starts one and a half
    /// turns before the middle and ends as far after; past the far side the later end runs outside
    /// the earlier one, so ends that overlap start clear of each other.
    pub fn wraps(&self, part: BodyPart, from: f64, to: f64, off: f64, thick: f64, to_back: bool) -> (Vec<Vec<P3>>, f64, P3) {
        let rows = (((to - from) / 20.0).ceil() as usize).clamp(1, 60);
        let ds = (to - from) / rows as f64;
        let down = self.site(part).2;
        let lines = (0..=rows)
            .into_par_iter()
            .map(|k| {
                let (loop_, o) = self.ring(part, from + ds * k as f64, off);
                let m = loop_.len();
                // The middle is the point facing furthest forward (or back).
                let face = self.site(part).3;
                let face = if to_back { mul(face, -1.0) } else { face };
                let mid = (0..m).max_by(|&a, &b| dot(sub(loop_[a], o), face).total_cmp(&dot(sub(loop_[b], o), face))).unwrap();
                // Put the exact front on the line: hull corners are uneven.
                let mut pts = Vec::with_capacity(3 * m + 1);
                for i in -(3 * m as i64) / 2..=(3 * m as i64) / 2 {
                    let q = loop_[(mid as i64 + i).rem_euclid(m as i64) as usize];
                    let turn = i as f64 / m as f64;
                    let out = (thick + 1.0) * (smooth((turn - 0.25) / 0.25) + smooth((turn - 1.25) / 0.25));
                    pts.push(add(q, mul(unit(sub(q, o)), out)));
                }
                pts
            })
            .collect();
        (lines, ds, down)
    }
}

fn smooth(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// The convex outline of a set of points, anticlockwise.
fn hull(mut p: Vec<Vec2>) -> Vec<Vec2> {
    p.sort_by(|a, b| a.x.total_cmp(&b.x).then(a.y.total_cmp(&b.y)));
    let mut out: Vec<Vec2> = Vec::new();
    for pass in 0..2 {
        let base = out.len();
        for &q in &p {
            while out.len() >= base + 2 {
                let (a, b) = (out[out.len() - 2], out[out.len() - 1]);
                if (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0.0 { break }
                out.pop();
            }
            out.push(q);
        }
        out.pop();
        if pass == 0 {
            p.reverse();
        }
    }
    out
}

// ---------- straps ----------

/// The size of what a strap carries: the bag's outside, its strap ends included.
#[derive(Clone, Copy, Debug)]
pub struct Load {
    /// Between the two ends of the strap (front to back as worn).
    pub width: f64,
    pub depth: f64,
    pub height: f64,
    /// Length of strap fixed flat down each side.
    pub tab: f64,
    /// How far each end steps out before it rises.
    pub flare: f64,
}

/// A strap over the body, in the bag's own coordinates (its base on z = 0).
#[derive(Clone, Debug)]
pub struct Strap {
    pub pts: Vec<P3>,
    /// Out from the leather's flesh side at each point (into the body).
    pub inward: Vec<P3>,
    pub length: f64,
    /// Where the body stands: its centre line, with the floor `lift` below the bag.
    pub at: [f64; 2],
    pub lift: f64,
}

/// The body turned side on beside the bag, the wearer's left toward the bag's back.
fn turned(p: P3) -> P3 {
    [p[1], -p[0], p[2]]
}
fn unturned(p: P3) -> P3 {
    [-p[1], p[0], p[2]]
}

/// The shortest line from `a` to `b` round the outside of the body, starting from one bowed out
/// `bow` to the front or back.
fn taut(s: &Solid, a: P3, b: P3, bow: f64, gap: f64) -> Vec<P3> {
    let mut p: Vec<P3> = (0..=4).map(|k| {
        let t = k as f64 / 4.0;
        add(lerp(a, b, t), [0.0, bow * (PI * t).sin(), 0.0])
    }).collect();
    for _ in 0..4 {
        let mut q = Vec::with_capacity(p.len() * 2);
        for w in p.windows(2) {
            q.extend([w[0], lerp(w[0], w[1], 0.5)]);
        }
        q.push(b);
        p = q;
        for _ in 0..70 {
            for k in 1..p.len() - 1 {
                let m = mul(add(p[k - 1], p[k + 1]), 0.5);
                let d = s.sdf(m);
                p[k] = if d < gap { add(m, mul(s.normal(m), gap - d)) } else { m };
            }
        }
    }
    p
}

impl Solid {
    /// The strap when the bag's base hangs `lift` above the floor.
    pub fn strap(&self, load: &Load, carry: Carry, lift: f64, thick: f64) -> Strap {
        // How far out the hip and leg come beside the bag.
        let mut side: f64 = 0.0;
        for k in 0..=12 {
            let z = lift + load.height * k as f64 / 12.0;
            for y in [-60.0, -30.0, 0.0, 30.0, 60.0] {
                let body = |x: f64| self.limb(Limb::Torso, [x, y, z]).min(self.limb(Limb::Leg(1.0), [x, y, z])) < 0.0;
                let (mut lo, mut hi) = (0.0, 600.0);
                if !body(lo) && !body(self.leg[1].0[0]) { continue }
                if !body(lo) { lo = self.leg[1].0[0] }
                for _ in 0..18 {
                    let m = (lo + hi) / 2.0;
                    if body(m) { lo = m } else { hi = m }
                }
                side = side.max(lo);
            }
        }
        let gap = thick / 2.0 + 1.5;
        let y = side + load.depth / 2.0 + 6.0;
        // On the slope of the shoulder, nearer the neck when it crosses the body.
        let sh = self.arm[0].0[0];
        let x = if carry == Carry::Across { -0.62 * sh } else { 0.72 * sh };
        let mut top = [x, self.ovals[5][3], self.height];
        while self.sdf(top) > gap && top[2] > 0.0 {
            top[2] -= (self.sdf(top) - gap).max(0.2) * 0.6;
        }
        // Into body coordinates: the bag's back is toward the body, its left end to the front.
        let end = |x: f64, z: f64| add(unturned([x, -y, 0.0]), [0.0, 0.0, z + lift]);
        let half = load.width / 2.0;
        let (h, w) = (load.height, half + load.flare);
        let mut front = taut(self, end(-w, h), top, -260.0, gap);
        let back = taut(self, top, end(w, h), 260.0, gap);
        front.extend(back.into_iter().skip(1));
        let n = front.len();
        let mut pts = vec![end(-half, h - load.tab)];
        let mut inward = vec![[0.0, 1.0, 0.0]];
        if load.flare > 0.0 {
            pts.push(end(-half, h));
            inward.push([0.0, 1.0, 0.0]);
        }
        for (k, p) in front.iter().enumerate() {
            // Square to the bag at its ends, flat on the body between.
            let t = if k <= n / 2 { k as f64 / (n / 2) as f64 } else { (n - 1 - k) as f64 / (n - 1 - n / 2) as f64 };
            let bag = [0.0, if k <= n / 2 { 1.0 } else { -1.0 }, 0.0];
            let skin = mul(self.normal(*p), -1.0);
            let near = smooth((self.sdf(*p) - gap) / 40.0).min(smooth(1.0 - t * 1.6));
            pts.push(*p);
            inward.push(unit(lerp(skin, bag, near)));
        }
        if load.flare > 0.0 {
            pts.push(end(half, h));
            inward.push([0.0, -1.0, 0.0]);
        }
        pts.push(end(half, h - load.tab));
        inward.push([0.0, -1.0, 0.0]);
        let length = pts.windows(2).map(|w| len(sub(w[1], w[0]))).sum();
        let shift = [0.0, y, -lift];
        Strap {
            pts: pts.into_iter().map(|p| add(turned(p), shift)).collect(),
            inward: inward.into_iter().map(turned).collect(),
            length,
            at: [0.0, y],
            lift,
        }
    }

    /// The strap when it is `length` long: the bag hangs as low as that lets it. None when it is
    /// too short to go over the shoulder with a bag under the arm.
    pub fn hang(&self, load: &Load, carry: Carry, length: f64, thick: f64) -> Option<Strap> {
        let (mut lo, mut hi) = (0.0, (0.76 * self.height - load.height).max(1.0));
        if self.strap(load, carry, hi, thick).length > length {
            return None;
        }
        let low = self.strap(load, carry, lo, thick);
        if low.length < length {
            return Some(low);
        }
        for _ in 0..11 {
            let m = (lo + hi) / 2.0;
            if self.strap(load, carry, m, thick).length > length { lo = m } else { hi = m }
        }
        Some(self.strap(load, carry, hi, thick))
    }

    /// Heights a bag is worn at (its middle, above the floor).
    pub fn levels(&self) -> [(&'static str, f64); 3] {
        [("waist", 0.62 * self.height), ("hip", 0.52 * self.height), ("thigh", 0.42 * self.height)]
    }
}

/// A height above the floor in words, on a body this tall.
pub fn level_name(tall: f64, z: f64) -> &'static str {
    let f = z / tall;
    if f > 0.67 { "chest height" } else if f > 0.57 { "the waist" } else if f > 0.46 { "the hip" } else if f > 0.34 { "the thigh" } else { "the knee or lower" }
}

// ---------- the distance field and the picture ----------

/// The skin as a grid of distances, for contact: a lookup instead of the whole sum.
pub struct Field {
    lo: P3,
    n: [usize; 3],
    step: f64,
    d: Vec<f32>,
}

fn grid(s: &Solid, step: f64) -> Field {
    let reach = s.arm.iter().map(|(p, r)| p[0] + r).fold(0.0, f64::max).max(s.ovals.iter().map(|o| o[1]).fold(0.0, f64::max)) + 40.0;
    let deep = s.ovals.iter().map(|o| o[2]).fold(0.11 * s.height, f64::max) + 50.0;
    let lo = [-reach, -deep, -30.0];
    let hi = [reach, deep, s.height + 30.0];
    let n = [0, 1, 2].map(|k| ((hi[k] - lo[k]) / step).ceil() as usize + 1);
    let d = (0..n[2]).into_par_iter().flat_map_iter(|k| {
        (0..n[0] * n[1]).map(move |ij| s.sdf([lo[0] + (ij % n[0]) as f64 * step, lo[1] + (ij / n[0]) as f64 * step, lo[2] + k as f64 * step]) as f32)
    }).collect();
    Field { lo, n, step, d }
}

impl Field {
    /// Distance (mm) and the way out.
    pub fn at(&self, p: P3) -> (f64, P3) {
        let mut i = [0usize; 3];
        let mut f = [0.0; 3];
        for k in 0..3 {
            let u = (p[k] - self.lo[k]) / self.step;
            if !(u >= 0.0 && u < (self.n[k] - 1) as f64) {
                return (1e3, [0.0, 0.0, 1.0]);
            }
            i[k] = u as usize;
            f[k] = u - i[k] as f64;
        }
        let at = |x: usize, y: usize, z: usize| self.d[((i[2] + z) * self.n[1] + i[1] + y) * self.n[0] + i[0] + x] as f64;
        let c = [[[at(0, 0, 0), at(0, 0, 1)], [at(0, 1, 0), at(0, 1, 1)]], [[at(1, 0, 0), at(1, 0, 1)], [at(1, 1, 0), at(1, 1, 1)]]];
        let w = |k: usize, s: usize| if s == 0 { 1.0 - f[k] } else { f[k] };
        let (mut d, mut g) = (0.0, [0.0; 3]);
        for x in 0..2 {
            for y in 0..2 {
                for z in 0..2 {
                    let q = c[x][y][z];
                    d += q * w(0, x) * w(1, y) * w(2, z);
                    g[0] += q * (2.0 * x as f64 - 1.0) * w(1, y) * w(2, z);
                    g[1] += q * (2.0 * y as f64 - 1.0) * w(0, x) * w(2, z);
                    g[2] += q * (2.0 * z as f64 - 1.0) * w(0, x) * w(1, y);
                }
            }
        }
        (d, unit(g))
    }
}

/// The grid for a body, kept from last time: the pattern is edited far more often than the body.
pub fn field(body: &Body) -> Arc<Field> {
    static LAST: Mutex<Option<(Body, Arc<Field>)>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((b, f)) = last.as_ref() {
        if b == body {
            return f.clone();
        }
    }
    let f = Arc::new(grid(&body.solid(), 8.0));
    *last = Some((body.clone(), f.clone()));
    f
}

#[derive(Clone, Debug, Serialize)]
pub struct BodyMesh {
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    pub indices: Vec<u32>,
}

/// The skin as triangles (surface nets, then drawn onto the exact surface).
pub fn mesh(body: &Body) -> BodyMesh {
    let s = body.solid();
    let g = grid(&s, 13.0);
    let n = g.n;
    let id = |x: usize, y: usize, z: usize| (z * n[1] + y) * n[0] + x;
    let mut cell = vec![u32::MAX; g.d.len()];
    let mut pts: Vec<P3> = Vec::new();
    for z in 0..n[2] - 1 {
        for y in 0..n[1] - 1 {
            for x in 0..n[0] - 1 {
                let c: Vec<(P3, f32)> = (0..8).map(|k| (k & 1, k >> 1 & 1, k >> 2)).map(|(a, b, c)| ([a as f64, b as f64, c as f64], g.d[id(x + a, y + b, z + c)])).collect();
                let inside = c.iter().filter(|q| q.1 < 0.0).count();
                if inside == 0 || inside == 8 { continue }
                let (mut sum, mut m) = ([0.0; 3], 0.0);
                for a in 0..8usize {
                    for bit in [1, 2, 4] {
                        let b = a | bit;
                        if b != a && (c[a].1 < 0.0) != (c[b].1 < 0.0) {
                            sum = add(sum, lerp(c[a].0, c[b].0, (c[a].1 / (c[a].1 - c[b].1)) as f64));
                            m += 1.0;
                        }
                    }
                }
                cell[id(x, y, z)] = pts.len() as u32;
                pts.push(add(g.lo, mul(add([x as f64, y as f64, z as f64], mul(sum, 1.0 / m)), g.step)));
            }
        }
    }
    let mut indices = Vec::new();
    let strides = [1, n[0], n[0] * n[1]];
    for z in 1..n[2] - 1 {
        for y in 1..n[1] - 1 {
            for x in 1..n[0] - 1 {
                let i = id(x, y, z);
                for k in 0..3 {
                    let (a, b) = (g.d[i] < 0.0, g.d[i + strides[k]] < 0.0);
                    if a == b { continue }
                    let (u, w) = (strides[(k + 1) % 3], strides[(k + 2) % 3]);
                    let q = [cell[i - u - w], cell[i - w], cell[i], cell[i - u]];
                    if q.contains(&u32::MAX) { continue }
                    if a { indices.extend([q[0], q[1], q[2], q[0], q[2], q[3]]) } else { indices.extend([q[0], q[2], q[1], q[0], q[3], q[2]]) }
                }
            }
        }
    }
    let done: Vec<(P3, P3)> = pts.into_par_iter().map(|mut p| {
        for _ in 0..2 {
            p = sub(p, mul(s.normal(p), s.sdf(p)));
        }
        (p, s.normal(p))
    }).collect();
    let flat = |f: fn(&(P3, P3)) -> P3, r: f64| done.iter().flat_map(|q| f(q).map(|c| ((c * r).round() / r) as f32)).collect();
    BodyMesh { positions: flat(|q| q.0, 100.0), normals: flat(|q| q.1, 1000.0), indices }
}

// ---------- pieces cut to the body ----------

/// A piece cut to go round (or, on the chest and back, over) a part of the body: `height` long,
/// its closing edges `gap` apart (negative laps them over). It comes placed on the mannequin.
pub fn fitted(body: &Body, part: BodyPart, height: f64, gap: f64, thickness: f64, material_id: &str, id: &str) -> Piece {
    let s = body.solid();
    let h = height.clamp(20.0, 1200.0);
    let mut pc;
    let mut place = Place { face: Face::Body, part, ..Default::default() };
    if matches!(part, BodyPart::Chest | BodyPart::Back) {
        let b = body.sane();
        let top = 0.822 * s.height;
        let h = h.max(0.16 * s.height);
        let quarter = |z: f64| s.tape(BodyPart::Chest, 0.72 * s.height - z) / 4.0 - gap / 2.0;
        let pit = 0.752 * s.height;
        let (neck, tip) = (b.neck_mm / (2.0 * PI) + 18.0, b.shoulder_mm * 0.42);
        let drop = if part == BodyPart::Chest { 0.05 } else { 0.014 } * s.height;
        let (chest, hem) = (quarter(pit).max(tip + 5.0), quarter(top - h).max(40.0));
        let (sy, py) = (0.012 * s.height, top - pit);
        let c = chest.max(hem);
        let r = |x: f64, y: f64| v(c + x, y);
        pc = panel(id, "", material_id, 2.0 * c, h);
        pc.vertices = vec![r(-neck, 0.0), r(neck, 0.0), r(tip, sy), r(chest, py), r(hem, h), r(-hem, h), r(-chest, py), r(-tip, sy)];
        let curve = |c1: Vec2, c2: Vec2| Edge::new(EdgeKind::Cubic { c1, c2 }, false);
        let hole = tip - 0.018 * s.height;
        pc.edges = vec![
            curve(r(-neck * 0.8, drop * 1.33), r(neck * 0.8, drop * 1.33)),
            Edge::line(false),
            curve(r(hole, py * 0.45), r(hole, py * 0.95)),
            Edge::line(false),
            Edge::line(false),
            Edge::line(false),
            curve(r(-hole, py * 0.95), r(-hole, py * 0.45)),
            Edge::line(false),
        ];
        place.offset.y = 0.72 * s.height - (top - h / 2.0);
    } else {
        // Round a cone the pattern is a slice of a ring.
        let round = |y: f64| (s.tape(part, y) + PI * thickness - gap).max(20.0);
        let (a, b) = (round(-h / 2.0), round(h / 2.0));
        let turn = (a - b).abs() / h;
        pc = panel(id, "", material_id, a.max(b), h);
        if turn > 0.01 {
            let segs = (turn / 1.0).ceil() as usize;
            let (near, far) = (a.min(b) / turn, a.max(b) / turn);
            // Apex above when it widens downward.
            let below = b > a;
            let at = |r: f64, th: f64| if below { v(r * th.sin(), r * th.cos()) } else { v(r * th.sin(), -r * th.cos()) };
            let step = turn / segs as f64;
            let k = 4.0 / 3.0 * (step / 4.0).tan();
            let tan = |th: f64| if below { v(th.cos(), -th.sin()) } else { v(th.cos(), th.sin()) };
            let (rt, rb) = if below { (near, far) } else { (far, near) };
            pc.vertices.clear();
            pc.edges.clear();
            let mut arc = |r: f64, from: f64, to: f64| {
                let dir = (to - from).signum();
                for i in 0..segs {
                    let (t0, t1) = (from + dir * step * i as f64, from + dir * step * (i + 1) as f64);
                    pc.vertices.push(at(r, t0));
                    pc.edges.push(Edge::new(EdgeKind::Cubic { c1: at(r, t0) + tan(t0) * (dir * k * r), c2: at(r, t1) - tan(t1) * (dir * k * r) }, false));
                }
                pc.vertices.push(at(r, to));
                pc.edges.push(Edge::line(false));
            };
            arc(rt, -turn / 2.0, turn / 2.0);
            arc(rb, turn / 2.0, -turn / 2.0);
            let bb = Rect::of(&pc.vertices);
            // The ring's bulge can pass its corners.
            let min = v(bb.min.x, bb.min.y.min(at(rt, 0.0).y).min(at(rb, 0.0).y));
            let mv = |q: &mut Vec2| *q = *q - min;
            pc.vertices.iter_mut().for_each(mv);
            for e in &mut pc.edges {
                if let EdgeKind::Cubic { c1, c2 } = &mut e.kind {
                    mv(c1);
                    mv(c2);
                }
            }
        }
        // A calf or forearm bulges between its ends: bow the closing edges out to follow it.
        let m = pc.vertices.len();
        let half = m / 2;
        let bow = (round(0.0) - (a + b) / 2.0) / 2.0;
        for (e, i, j) in [(half - 1, half - 1, half), (m - 1, m - 1, 0)] {
            let (p, q) = (pc.vertices[i], pc.vertices[j]);
            let out = v(if i == half - 1 { 1.0 } else { -1.0 }, 0.0) * (bow * 4.0 / 3.0);
            pc.edges[e] = Edge::new(EdgeKind::Cubic { c1: p + (q - p) * (1.0 / 3.0) + out, c2: p + (q - p) * (2.0 / 3.0) + out }, false);
        }
        if gap > 0.0 {
            // Holes to lace the opening, in pairs down the two closing edges.
            let (tl, tr, br, bl) = (pc.vertices[0], pc.vertices[half - 1], pc.vertices[half], pc.vertices[m - 1]);
            let count = ((h - 20.0) / 20.0).floor().max(1.0) as usize;
            for (side, a, b, into) in [("l", tl, bl, (tr - tl).normalized()), ("r", tr, br, (tl - tr).normalized())] {
                for i in 0..=count {
                    let t = (10.0 + (h - 20.0) * i as f64 / count as f64) / h;
                    let c = a + (b - a) * t + into * (9.0 - bow * 4.0 * t * (1.0 - t));
                    pc.holes.push(Hole { id: format!("{id}-lace-{side}{i}"), center: c, diameter_mm: 3.0, label: "Lace".into(), length_mm: 0.0, angle_deg: 0.0, outline: vec![] });
                }
            }
        }
    }
    pc.name = part.piece_name().into();
    pc.place = Some(place);
    pc
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_tape_reads_what_was_typed() {
        for z in sizes() {
            let s = z.body.solid();
            for (part, want) in [(BodyPart::Chest, z.body.chest_mm), (BodyPart::Waist, z.body.waist_mm), (BodyPart::Hips, z.body.hips_mm)] {
                let got = s.tape(part, 0.0);
                assert!((got - want).abs() < want * 0.01, "{} {part:?}: {got:.0} for {want:.0}", z.name);
            }
            let widest = |part: BodyPart| (-20..=20).map(|k| s.tape(part, k as f64 * 6.0)).fold(0.0, f64::max);
            assert!((widest(BodyPart::LeftForearm) - z.body.forearm_mm).abs() < 12.0, "{} forearm {:.0}", z.name, widest(BodyPart::LeftForearm));
            assert!((widest(BodyPart::RightShin) - z.body.calf_mm).abs() < 16.0, "{} calf {:.0}", z.name, widest(BodyPart::RightShin));
        }
    }

    #[test]
    fn silly_measurements_still_make_a_body() {
        let b = Body { chest_mm: 0.0, waist_mm: f64::NAN, height_mm: 1e9, ..Default::default() };
        let s = b.solid();
        assert!(s.tape(BodyPart::Chest, 0.0).is_finite());
        assert!(mesh(&b).positions.iter().all(|c| c.is_finite()));
    }

    #[test]
    fn the_grid_matches_the_body() {
        let b = Body::default();
        let (s, f) = (b.solid(), field(&b));
        let m = mesh(&b);
        assert!(m.indices.len() > 20_000 && m.positions.len() == m.normals.len());
        for p in m.positions.chunks(3).step_by(7) {
            let p = [p[0] as f64, p[1] as f64, p[2] as f64];
            assert!(s.sdf(p).abs() < 2.0 && f.at(p).0.abs() < 3.0, "{p:?}: {} {}", s.sdf(p), f.at(p).0);
        }
        // Faces point outward.
        let q = |i: u32| { let i = i as usize * 3; [m.positions[i] as f64, m.positions[i + 1] as f64, m.positions[i + 2] as f64] };
        let out = m.indices.chunks(3).filter(|t| {
            let n = cross(sub(q(t[1]), q(t[0])), sub(q(t[2]), q(t[0])));
            dot(n, s.normal(q(t[0]))) > 0.0
        }).count();
        assert!(out as f64 > 0.99 * m.indices.len() as f64 / 3.0);
    }

    fn bag() -> Load {
        Load { width: 280.0, depth: 90.0, height: 220.0, tab: 40.0, flare: 0.0 }
    }

    #[test]
    fn straps_are_taut_outside_the_body_and_a_sensible_length() {
        let s = Body { carry: Carry::Across, ..Default::default() }.solid();
        let [(_, waist), (_, hip), (_, thigh)] = s.levels();
        let l = |c, z: f64| s.strap(&bag(), c, z - 110.0, 3.0).length;
        for c in [Carry::Shoulder, Carry::Across] {
            eprintln!("{c:?} {:.0} {:.0} {:.0}", l(c, waist), l(c, hip), l(c, thigh));
            assert!(l(c, waist) < l(c, hip) && l(c, hip) < l(c, thigh));
            let st = s.strap(&bag(), c, hip - 110.0, 3.0);
            for p in &st.pts {
                let q = unturned([p[0] - st.at[0], p[1] - st.at[1], p[2]]);
                assert!(s.sdf([q[0], q[1], q[2] + st.lift]) > 0.5, "{c:?} inside at {q:?}");
            }
        }
        // Across the body takes more than over one shoulder, and both are real strap lengths.
        assert!(l(Carry::Across, hip) > l(Carry::Shoulder, hip) + 80.0);
        assert!((900.0..1500.0).contains(&l(Carry::Across, hip)), "{}", l(Carry::Across, hip));
    }

    #[test]
    fn a_strap_of_that_length_hangs_the_bag_there() {
        let s = Body { carry: Carry::Across, ..Default::default() }.solid();
        let want = s.levels()[1].1 - 110.0;
        let l = s.strap(&bag(), Carry::Across, want, 3.0).length;
        let got = s.hang(&bag(), Carry::Across, l, 3.0).unwrap().lift;
        assert!((got - want).abs() < 6.0, "{got} for {want}");
        assert!(s.hang(&bag(), Carry::Across, 400.0, 3.0).is_none());
    }

    #[test]
    fn a_bracer_is_cut_to_the_arm() {
        let b = Body::default();
        let s = b.solid();
        let pc = fitted(&b, BodyPart::LeftForearm, 180.0, 30.0, 3.0, "m1", "p");
        let m = pc.vertices.len();
        assert_eq!(m, pc.edges.len());
        assert!(pc.holes.len() >= 12);
        let mut p = crate::templates::blank();
        p.pieces = vec![pc];
        let c = crate::compute::compute(&p);
        let bb = Rect::of(&c.pieces[0].outline);
        assert!(bb.width() < s.tape(BodyPart::LeftForearm, -90.0) && bb.width() > 200.0 && (bb.height() - 180.0).abs() < 25.0, "{bb:?}");
    }
}
