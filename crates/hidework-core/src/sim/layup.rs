//! Laying pieces up before they are sewn, the way a maker does at the bench: how far a fold can
//! close round the layers inside it, which half of a folded panel a pocket goes on, and how a
//! gusset stands between the two sides it is sewn to.

use super::*;
use crate::model::Orientation;

/// Room a thumb or a folded edge leaves between a pocket and the spine (mm).
const SPINE_MM: f64 = 6.0;
/// Air between two layers as they are laid up (mm).
pub(super) const AIR_MM: f64 = 0.8;

/// How far each fold can close (degrees) with the layers that lie inside it: a lined wallet with
/// pockets stands a little open, as a real one does, instead of starting with its layers crushed
/// through each other.
pub(super) fn open_angle(project: &Project, computed: &crate::compute::ComputedProject, wanted: f64) -> f64 {
    let thick = |id: &str| computed.pieces.iter().find(|c| c.id == id).map_or(1.0, |c| c.thickness_mm);
    let mut best = wanted;
    for cp in &computed.pieces {
        let Some(shift) = cp.folds.iter().map(|f| f.shift_mm).min_by(f64::total_cmp) else { continue };
        if project.piece(&cp.id).and_then(|p| p.place.as_ref()).is_some_and(|p| p.face != crate::model::Face::Flat) {
            continue;
        }
        // Whatever is sewn or glued to it, directly or through a layer already counted.
        let mut stack = vec![cp.id.clone()];
        let mut grew = true;
        while grew {
            grew = false;
            let mut link = |a: &str, b: &str| {
                if stack.iter().any(|s| s == a) && !stack.iter().any(|s| s == b) {
                    stack.push(b.to_string());
                    grew = true;
                }
            };
            for j in &project.joins {
                // A gusset stands across the fold; only layers lying against the panel fill it.
                let seams = project.joins.iter().filter(|k| k.b.piece_id == j.b.piece_id && k.a.piece_id == j.a.piece_id).count();
                if j.onto_face() {
                    link(&j.b.piece_id, &j.a.piece_id);
                } else if seams == 1 && j.a.piece_id != j.b.piece_id {
                    link(&j.a.piece_id, &j.b.piece_id);
                }
            }
            for l in &project.laminates {
                link(&l.a, &l.b);
                link(&l.b, &l.a);
            }
        }
        // A loop or strap on the outside does not fill the fold; a layer that folds with it does.
        let lined = stack.iter().skip(1).any(|id| computed.pieces.iter().any(|c| c.id == *id && !c.folds.is_empty()));
        if !lined {
            continue;
        }
        let full = cp.thickness_mm / 2.0 + stack.iter().skip(1).map(|s| thick(s) + AIR_MM).sum::<f64>();
        let through = cp.thickness_mm / 2.0 + stack.iter().skip(1).filter(|s| computed.pieces.iter().any(|c| c.id == **s && !c.folds.is_empty())).map(|s| thick(s) + AIR_MM).sum::<f64>();
        let mut deg = 180.0f64;
        while deg > 40.0 {
            let r = shift / deg.to_radians();
            if r >= through && r + SPINE_MM * ((180.0 - deg).to_radians() / 2.0).sin() >= full {
                break;
            }
            deg -= 5.0;
        }
        best = best.min(deg);
    }
    best
}

/// Where a piece `w` wide and `h` tall sewn onto the face of `base` goes when nobody has said:
/// centred and level with the bottom, but on one side of any fold. In a panel at the end of the
/// piece it goes out to the edge, clear of the spine. Returns the shift from centred-and-level.
pub(super) fn beside_fold(base: &ComputedPiece, w: f64, h: f64) -> Vec2 {
    let b = base.bounds;
    let horizontal = base.folds.iter().any(|f| f.orientation == Orientation::Horizontal);
    let (lo, hi, size) = if horizontal { (b.min.y, b.max.y, h) } else { (b.min.x, b.max.x, w) };
    let mut bands: Vec<(f64, f64)> = base.folds.iter().filter(|f| (f.orientation == Orientation::Horizontal) == horizontal).map(|f| (f.at, f.at + f.shift_mm)).collect();
    bands.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut panels = Vec::new();
    let mut start = lo;
    for (a, z) in bands.into_iter().chain([(hi, hi)]) {
        panels.push((start, a));
        start = z;
    }
    let fits: Vec<(f64, f64)> = panels.into_iter().filter(|(a, z)| z - a >= size).collect();
    // A pocket keeps to the bottom panel of a piece folded across; otherwise the first with room.
    let Some(&(a, z)) = (if horizontal { fits.last() } else { fits.first() }) else { return v(0.0, 0.0) };
    if horizontal {
        v(0.0, z - hi)
    } else {
        let c = if a <= lo + 0.01 { a + size / 2.0 } else if z >= hi - 0.01 { z - size / 2.0 } else { (a + z) / 2.0 };
        v(c - (lo + hi) / 2.0, 0.0)
    }
}

/// The turn and shift that carry `from` onto `to` with the least squared error (Horn 1987), and
/// the root mean square distance left.
pub(super) fn rigid_fit(from: &[P3], to: &[P3]) -> Option<(impl Fn(P3) -> P3, f64)> {
    let n = from.len();
    if n < 3 || to.len() != n {
        return None;
    }
    let mean = |p: &[P3]| scale(p.iter().fold([0.0; 3], |a, q| add(a, *q)), 1.0 / n as f64);
    let (cf, ct) = (mean(from), mean(to));
    let mut s = [[0.0f64; 3]; 3];
    let mut size = 0.0;
    for (p, q) in from.iter().zip(to) {
        let (p, q) = (sub(*p, cf), sub(*q, ct));
        size += dot(p, p) + dot(q, q);
        for r in 0..3 {
            for c in 0..3 {
                s[r][c] += p[r] * q[c];
            }
        }
    }
    let m = [
        [s[0][0] + s[1][1] + s[2][2], s[1][2] - s[2][1], s[2][0] - s[0][2], s[0][1] - s[1][0]],
        [s[1][2] - s[2][1], s[0][0] - s[1][1] - s[2][2], s[0][1] + s[1][0], s[2][0] + s[0][2]],
        [s[2][0] - s[0][2], s[0][1] + s[1][0], s[1][1] - s[0][0] - s[2][2], s[1][2] + s[2][1]],
        [s[0][1] - s[1][0], s[2][0] + s[0][2], s[1][2] + s[2][1], s[2][2] - s[0][0] - s[1][1]],
    ];
    // Largest eigenvector by power iteration; the shift makes every eigenvalue positive.
    let mut q = [0.9, 0.31, 0.23, 0.17];
    for _ in 0..400 {
        let mut w = [0.0; 4];
        for r in 0..4 {
            w[r] = (0..4).map(|c| m[r][c] * q[c]).sum::<f64>() + size * q[r];
        }
        let l = w.iter().map(|a| a * a).sum::<f64>().sqrt();
        if l < 1e-30 {
            return None;
        }
        q = w.map(|a| a / l);
    }
    let turn = move |p: P3| turned(q, p);
    let f = move |p: P3| add(turn(sub(p, cf)), ct);
    let err = (from.iter().zip(to).map(|(p, q)| dot(sub(f(*p), *q), sub(f(*p), *q))).sum::<f64>() / n as f64).sqrt();
    Some((f, err))
}

/// `p` turned by the unit quaternion `q` (w, x, y, z).
pub(super) fn turned(q: [f64; 4], p: P3) -> P3 {
    let u = [q[1], q[2], q[3]];
    let t = scale(cross(u, p), 2.0);
    add(add(p, scale(t, q[0])), cross(u, t))
}
