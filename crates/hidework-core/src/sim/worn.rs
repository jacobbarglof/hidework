//! What the mannequin wears: pieces drawn snug round a part of it, or a bag hung from its
//! shoulder by the bag's own strap, and how each of them fits.

use super::*;
use crate::body::{self, Field, Strap};
use crate::compute::ComputedProject;
use crate::model::{Body, BodyPart, Carry, Face, Piece};
use std::sync::Arc;

/// How firmly a worn piece is held to the body, pascals: a strap or lace done up snugly.
const SNUG_PA: f64 = 350.0;
/// How near the skin a strap has hold of a piece (mm).
const SNUG_REACH: f64 = 70.0;

/// Where the mannequin stands (mm) and how far it is turned to its right, seen from above.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BodyPose {
    pub at: [f64; 3],
    pub turn_deg: f64,
}

/// How something worn fits.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worn {
    pub piece_id: String,
    pub name: String,
    pub part: Option<BodyPart>,
    /// "open", "meets", "laps", "tight", "loose", "hangs" or "short".
    pub verdict: String,
    /// Left open between its closing edges (negative laps over), at its narrowest and widest.
    pub gap_mm: Option<[f64; 2]>,
    /// The furthest it stands off the body now, leaving out the odd corner.
    pub off_mm: Option<f64>,
    pub message: String,
}

#[derive(Clone)]
struct Fitting {
    piece_id: String,
    name: String,
    part: Option<BodyPart>,
    verdict: &'static str,
    gap: Option<[f64; 2]>,
    message: String,
}

#[derive(Clone, Default)]
pub(super) struct Wear {
    body: Option<Body>,
    field: Option<Arc<Field>>,
    at: P3,
    turned: bool,
    strap: Option<(String, Strap)>,
    dressed: bool,
    /// How tall the body is and the bag it carries (mm).
    levels: Option<(f64, f64)>,
    /// For each simulated piece: is it on the body.
    pub pieces: Vec<bool>,
    fittings: Vec<Fitting>,
    /// The worn strap's stretch springs, from the shoulder outward.
    strung: Vec<usize>,
}

/// Leather round a tube has to go round its own middle.
fn round_it(tape: f64, thickness: f64) -> f64 {
    tape + std::f64::consts::PI * thickness
}

/// The width of an outline `y` down it, from its first edge to its last.
fn across(outline: &[Vec2], y: f64) -> Option<f64> {
    let mut hits: Vec<f64> = vec![];
    for k in 0..outline.len() {
        let (a, b) = (outline[k], outline[(k + 1) % outline.len()]);
        if (a.y <= y) != (b.y <= y) {
            hits.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
        }
    }
    let lo = hits.iter().cloned().fold(f64::INFINITY, f64::min);
    let hi = hits.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    (hi > lo).then_some(hi - lo)
}

fn fit_round(project: &Project, s: &body::Solid, pc: &Piece, cp: &ComputedPiece) -> Fitting {
    let place = pc.place.clone().unwrap_or_default();
    let part = place.part;
    let b = crate::geom::Rect::of(&cp.outline);
    let mid = b.center().y - place.offset.y;
    let mut gaps = [f64::INFINITY, f64::NEG_INFINITY];
    let mut girth: f64 = 0.0;
    // A piece for a tapering part is a slice of a ring: measure round its arcs, corner to corner,
    // and take the level of each from the middle, where the piece is placed.
    let out = &cp.outline;
    let corner = |su: f64, sv: f64| (0..out.len()).min_by(|&i, &j| {
        let f = |p: Vec2| 3.0 * su * (p.x - b.min.x) / b.width().max(1e-9) + sv * (p.y - b.min.y) / b.height().max(1e-9);
        f(out[i]).total_cmp(&f(out[j]))
    }).unwrap_or(0);
    let (tl, tr, bl, br) = (corner(1.0, 1.0), corner(-1.0, 1.0), corner(1.0, -1.0), corner(-1.0, -1.0));
    let arc = |i: usize, j: usize| {
        let run = |mut i: usize, j: usize| {
            let mut l = 0.0;
            while i != j {
                let k = (i + 1) % out.len();
                l += out[i].dist(out[k]);
                i = k;
            }
            l
        };
        (run(i, j).min(run(j, i)) / out[i].dist(out[j]).max(1e-9)).clamp(1.0, 1.6)
    };
    // (A panel's top edge is a neckline and shoulders, not an arc round the body.)
    let panel = matches!(part, BodyPart::Chest | BodyPart::Back);
    let (bulge_top, bulge_foot) = if panel { (1.0, 1.0) } else { (arc(tl, tr), arc(bl, br)) };
    let column: Vec<f64> = (0..out.len()).filter_map(|k| {
        let (p, q, x) = (out[k], out[(k + 1) % out.len()], b.center().x + 0.01);
        ((p.x <= x) != (q.x <= x)).then(|| p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x))
    }).collect();
    let (c0, c1) = column.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |r, &y| (r.0.min(y), r.1.max(y)));
    let mix = |a: f64, b: f64, t: f64| a + (b - a) * t;
    for t in [0.06, 0.25, 0.5, 0.75, 0.94] {
        let y = mix((out[tl].y + out[tr].y) / 2.0, (out[bl].y + out[br].y) / 2.0, t);
        if let Some(w) = across(out, y) {
            let w = w * mix(bulge_top, bulge_foot, t);
            let g = round_it(s.tape(part, mix(c0, c1, t) - mid), cp.thickness_mm);
            girth = girth.max(g);
            gaps = [gaps[0].min(g - w), gaps[1].max(g - w)];
        }
    }
    let sewn = project.joins.iter().any(|j| j.a.piece_id == pc.id && j.b.piece_id == pc.id);
    let [lo, hi] = gaps;
    let range = |a: f64, b: f64| if b - a < 4.0 { format!("{:.0} mm", (a + b) / 2.0) } else { format!("{a:.0} to {b:.0} mm") };
    let (verdict, what) = if sewn && hi > 2.0 {
        ("tight", format!("{:.0} mm too tight", hi))
    } else if sewn && -lo > 25.0 {
        ("loose", format!("{:.0} mm loose round it", -lo))
    } else if sewn {
        ("meets", "fits".into())
    } else if lo > 0.45 * girth {
        ("open", format!("goes {:.0}% of the way round", 100.0 * (1.0 - (lo + hi) / (2.0 * girth))))
    } else if lo > 3.0 {
        ("open", format!("open by {}", range(lo, hi)))
    } else if hi < -3.0 {
        ("laps", format!("laps over by {}", range(-hi, -lo)))
    } else if hi - lo < 8.0 {
        ("meets", "its edges just meet".into())
    } else {
        ("open", format!("laps {:.0} mm at one end, open {:.0} mm at the other", (-lo).max(0.0), hi.max(0.0)))
    };
    Fitting { piece_id: pc.id.clone(), name: pc.name.clone(), part: Some(part), verdict, gap: Some(gaps), message: format!("{} on the {}: {what}", pc.name, part.name()) }
}

impl Wear {
    pub fn new(project: &Project, computed: &ComputedProject) -> Wear {
        let Some(mut body) = arrange::body_of(project) else { return Wear::default() };
        let dressed = arrange::dressed(project);
        if dressed || arrange::strap_piece(project).is_none() {
            body.carry = Carry::Beside;
        }
        let mut w = Wear { dressed, field: Some(body::field(&body)), ..Default::default() };
        let solid = body.solid();
        let of = |id: &str| computed.pieces.iter().find(|c| c.id == id);
        if dressed {
            for pc in &project.pieces {
                if let (Some(cp), Some(Face::Body)) = (of(&pc.id), pc.place.as_ref().map(|p| p.face)) {
                    w.fittings.push(fit_round(project, &solid, pc, cp));
                }
            }
        } else if body.carry != Carry::Beside {
            if let Some((pc, cp)) = arrange::strap_piece(project).and_then(|pc| Some((pc, of(&pc.id)?))) {
                let load = arrange::load_of(project);
                w.levels = Some((solid.height, load.height));
                let long = crate::geom::Rect::of(&cp.outline).width();
                match solid.hang(&load, body.carry, long, cp.thickness_mm) {
                    Some(st) => {
                        let message = format!("The {long:.0} mm strap");
                        w.fittings.push(Fitting { piece_id: pc.id.clone(), name: pc.name.clone(), part: None, verdict: "hangs", gap: None, message });
                        w.at = mm([st.at[0], st.at[1], 0.0]);
                        w.turned = true;
                        w.strap = Some((pc.id.clone(), st));
                    }
                    None => {
                        let way = if body.carry == Carry::Across { "across the body" } else { "over the shoulder" };
                        w.fittings.push(Fitting { piece_id: pc.id.clone(), name: pc.name.clone(), part: None, verdict: "short", gap: None, message: format!("The {long:.0} mm strap is too short to go {way}") });
                    }
                }
            }
        }
        w.body = Some(body);
        w
    }

    pub fn dressed(&self) -> bool {
        self.dressed
    }

    pub fn strap_frame(&self, pc: &Piece, cp: &ComputedPiece) -> Option<arrange::Frame> {
        self.strap.as_ref().filter(|(id, _)| *id == pc.id).map(|(_, s)| arrange::strap_frame(cp, s))
    }

    /// How far up everything starts, when the body sets it (metres).
    pub fn lift_m(&self) -> Option<f64> {
        if self.dressed { Some(0.0) } else { self.strap.as_ref().map(|(_, s)| s.lift / 1000.0) }
    }

    /// Settle where the body stands; on its own it stands clear behind the work.
    pub fn stand(&mut self, x: &[P3]) -> Option<BodyPose> {
        self.body.as_ref()?;
        if !self.dressed && self.strap.is_none() {
            let (lo, hi) = bounds3(x, 0.0);
            self.at = [(lo[0] + hi[0]) / 2.0, hi[1] + 0.3, 0.0];
        }
        Some(BodyPose { at: scale(self.at, 1000.0), turn_deg: if self.turned { 90.0 } else { 0.0 } })
    }

    /// Distance to the skin (metres) and the way out of it.
    pub fn skin(&self, p: P3) -> Option<(f64, P3)> {
        let f = self.field.as_ref()?;
        let q = scale(sub(p, self.at), 1000.0);
        let (d, n) = f.at(if self.turned { [-q[1], q[0], q[2]] } else { q });
        Some((d / 1000.0, if self.turned { [n[1], -n[0], n[2]] } else { n }))
    }
}

impl Sim {
    /// The stretch springs of a worn strap, from the shoulder outward.
    pub(super) fn string_strap(&mut self) {
        let Some((id, _)) = &self.wear.strap else { return };
        let Some(p) = self.info.pieces.iter().find(|p| p.id == *id) else { return };
        let r = p.vertex_start as usize..(p.vertex_start + p.vertex_count) as usize;
        let Some(top) = r.clone().max_by(|&a, &b| self.x[a][2].total_cmp(&self.x[b][2])) else { return };
        let from = self.rest2d[top].x;
        let out = |s: &Spring| (self.rest2d[s.a].x + self.rest2d[s.b].x - 2.0 * from).abs();
        let mut order: Vec<usize> = (0..self.springs.len()).filter(|&k| r.contains(&self.springs[k].a) && r.contains(&self.springs[k].b)).collect();
        order.sort_by(|&a, &b| out(&self.springs[a]).total_cmp(&out(&self.springs[b])));
        self.wear.strung = order;
    }

    /// Hold a worn strap to its length. The one pass every other piece gets cannot carry a bag's
    /// weight up a metre of light points, and the strap would draw out like elastic: sweep along
    /// it, up to the shoulder and back down.
    pub(super) fn hold_strap(&mut self, dt: f64, lambda: &mut [f64]) {
        for pass in 0..STRAP_PASSES {
            for n in 0..self.wear.strung.len() {
                let k = self.wear.strung[if pass % 2 == 0 { self.wear.strung.len() - 1 - n } else { n }];
                let s = &self.springs[k];
                let (wa, wb) = (self.inv[s.a], self.inv[s.b]);
                let d = sub(self.x[s.b], self.x[s.a]);
                let l = norm(d);
                if l <= s.rest || wa + wb == 0.0 {
                    continue;
                }
                let dl = -(l - s.rest) / (wa + wb + 1.0 / (s.w * dt * dt));
                let g = scale(d, dl / l);
                self.x[s.a] = sub(self.x[s.a], scale(g, wa));
                self.x[s.b] = add(self.x[s.b], scale(g, wb));
                lambda[k] += dl;
            }
        }
    }

    /// Draw worn pieces onto the body.
    pub(super) fn snug(&self, acc: &mut [P3]) {
        if !self.wear.dressed {
            return;
        }
        for i in 0..self.x.len() {
            if !self.wear.pieces.get(self.piece_of[i] as usize).copied().unwrap_or(false) {
                continue;
            }
            if let Some((d, n)) = self.wear.skin(self.x[i]) {
                if d < SNUG_REACH / 1000.0 {
                    let t = self.half_t[i] * 2.0;
                    acc[i] = add(acc[i], scale(n, -SNUG_PA / (DENSITY * t)));
                }
            }
        }
    }

    pub fn worn(&self) -> Vec<Worn> {
        self.wear.fittings.iter().map(|f| {
            let off = f.part.and_then(|_| {
                let p = self.info.pieces.iter().find(|p| p.id == f.piece_id)?;
                let mut d: Vec<f64> = (p.vertex_start as usize..(p.vertex_start + p.vertex_count) as usize)
                    .filter_map(|i| Some((self.wear.skin(self.x[i])?.0 - self.half_t[i]) * 1000.0)).collect();
                d.sort_by(f64::total_cmp);
                d.get(d.len() * 95 / 100).map(|v| v.max(0.0))
            });
            let message = match off {
                _ if f.verdict == "hangs" => {
                    // Where it hangs now: the strap draws the bag's sides in as it takes the weight.
                    let up = self.x.iter().map(|p| p[2]).fold(f64::INFINITY, f64::min) * 1000.0;
                    let (tall, bag) = self.wear.levels.unwrap_or((1770.0, 200.0));
                    if up < 15.0 {
                        format!("{} is too long: the bag reaches the floor.", f.message)
                    } else {
                        format!("{} hangs the bag at {}, {up:.0} mm off the floor.", f.message, body::level_name(tall, up + bag / 2.0))
                    }
                }
                Some(o) if self.time > 0.5 && o >= 100.0 => format!("{}. It has come off.", f.message),
                Some(o) if self.time > 0.5 && o >= 6.0 => format!("{}. Stands up to {o:.0} mm off.", f.message),
                _ => format!("{}.", f.message),
            };
            Worn { piece_id: f.piece_id.clone(), name: f.name.clone(), part: f.part, verdict: f.verdict.into(), gap_mm: f.gap, off_mm: off, message }
        }).collect()
    }

    pub(super) fn worn_note(&self) -> Option<String> {
        let w = self.worn();
        (!w.is_empty()).then(|| w.into_iter().map(|w| w.message).collect::<Vec<_>>().join(" "))
    }
}

/// Sweeps along a worn strap each substep.
const STRAP_PASSES: usize = 12;

/// Leather's usual density (kg/m3), to turn that pressure into a pull on each point.
const DENSITY: f64 = 900.0;

#[cfg(test)]
mod tests {
    use super::*;

    fn wearing(part: BodyPart, h: f64, gap: f64) -> Project {
        let mut p = crate::templates::blank();
        let mat = p.materials[0].clone();
        let b = Body::default();
        p.pieces = vec![body::fitted(&b, part, h, gap, mat.thickness_mm, &mat.id, "p")];
        p.body = Some(b);
        p
    }

    fn deepest(s: &Sim) -> f64 {
        (0..s.x.len()).map(|i| (s.half_t[i] - s.wear.skin(s.x[i]).unwrap().0) * 1000.0).fold(0.0, f64::max)
    }

    #[test]
    fn made_pieces_stay_on_and_fit() {
        for (part, h) in [(BodyPart::LeftForearm, 180.0), (BodyPart::RightShin, 260.0), (BodyPart::Waist, 45.0), (BodyPart::Chest, 420.0), (BodyPart::Back, 420.0), (BodyPart::LeftThigh, 200.0), (BodyPart::Neck, 40.0), (BodyPart::RightUpperArm, 90.0), (BodyPart::Hips, 60.0), (BodyPart::Head, 35.0), (BodyPart::LeftShoulder, 110.0)] {
            let p = wearing(part, h, 30.0);
            let mut s = Sim::new(&p, SimSpec { resolution: 300, ..Default::default() }).unwrap();
            let z0 = s.x.iter().map(|p| p[2]).sum::<f64>() / s.x.len() as f64;
            s.step(270);
            let z1 = s.x.iter().map(|p| p[2]).sum::<f64>() / s.x.len() as f64;
            let w = &s.worn()[0];
            eprintln!("{part:?}: slid {:.0} mm, {:.1} mm into the skin, {}", (z0 - z1) * 1000.0, deepest(&s), w.message);
            assert!((z0 - z1).abs() < 0.03, "{part:?} slid {:.0} mm", (z0 - z1) * 1000.0);
            assert!(deepest(&s) < 2.0, "{part:?} is {:.1} mm into the body", deepest(&s));
            assert!(w.off_mm.unwrap() < 45.0, "{part:?}: {w:?}");
            if !matches!(part, BodyPart::Chest | BodyPart::Back) {
                let g = w.gap_mm.unwrap();
                // A flat band cannot follow the dome of a head.
                assert!(g[0] > 12.0 && g[1] < if part == BodyPart::Head { 65.0 } else { 48.0 }, "{part:?}: {w:?}");
            }
        }
    }

    #[test]
    fn a_bag_hangs_from_the_shoulder_by_its_own_strap() {
        for carry in [Carry::Shoulder, Carry::Across] {
            let mut p = crate::bags::bag(&crate::bags::BagParams::style_defaults(crate::bags::BagStyle::Messenger));
            p.body = Some(Body { carry, ..Default::default() });
            let want = arrange::strap_lengths(&p).into_iter().find(|l| l.carry == carry && l.level == "hip").unwrap().length_mm;
            let id = arrange::strap_piece(&p).unwrap().id.clone();
            arrange::set_length(p.pieces.iter_mut().find(|q| q.id == id).unwrap(), want);
            let mut s = Sim::new(&p, SimSpec { resolution: 300, ..Default::default() }).unwrap();
            let low = |s: &Sim| s.x.iter().map(|p| p[2]).fold(f64::INFINITY, f64::min) * 1000.0;
            let a = low(&s);
            s.step(360);
            eprintln!("{carry:?}: strap {want:.0}, {a:.0} mm up, then {:.0}; {:.1} mm in; {}", low(&s), deepest(&s), s.worn()[0].message);
            let mine = s.wear.strung.iter().map(|&k| &s.springs[k]).map(|q| norm(sub(s.x[q.a], s.x[q.b])) / q.rest).fold(0.0, f64::max);
            assert!(mine < 1.12, "{carry:?} strap drawn out {mine:.2} times");
            assert!(s.worn()[0].message.contains("the hip"), "{:?}", s.worn());
            assert!((low(&s) - a).abs() < 90.0, "{carry:?} moved from {a:.0} to {:.0}", low(&s));
            // The strap is still on the shoulder.
            let top = |x: &[P3]| x.iter().map(|p| p[2]).fold(0.0, f64::max);
            assert!((top(&s.x) - top(&s.start)).abs() < 0.03, "{carry:?} strap top {:.3} from {:.3}", top(&s.x), top(&s.start));
        }
    }

    #[test]
    fn a_belt_goes_over_a_breastplate() {
        let mut p = wearing(BodyPart::Chest, 420.0, 25.0);
        let mat = p.materials[0].clone();
        p.pieces.push(body::fitted(&Body::default(), BodyPart::Waist, 45.0, 25.0, mat.thickness_mm, &mat.id, "belt"));
        let mut s = Sim::new(&p, SimSpec { resolution: 300, ..Default::default() }).unwrap();
        s.step(180);
        let out = |k: usize| {
            let i = &s.info.pieces[k];
            // Points in front, at the height of the belt.
            let d: Vec<f64> = (i.vertex_start as usize..(i.vertex_start + i.vertex_count) as usize)
                .filter(|&q| s.x[q][1] < -0.05 && s.x[q][0].abs() < 0.08 && (s.x[q][2] - Body::default().solid().level(BodyPart::Waist) / 1000.0).abs() < 0.02)
                .map(|q| s.wear.skin(s.x[q]).unwrap().0 * 1000.0).collect();
            d.iter().sum::<f64>() / d.len() as f64
        };
        eprintln!("plate {:.1} mm out, belt {:.1}, {} crossings", out(0), out(1), s.crossings().len());
        assert!(out(1) > out(0) + 0.8, "belt {:.2} plate {:.2}", out(1), out(0));
        assert_eq!(s.crossings().len(), 0);
    }

    #[test]
    fn a_strap_can_be_too_short() {
        let mut p = crate::bags::bag(&crate::bags::BagParams::style_defaults(crate::bags::BagStyle::Messenger));
        p.body = Some(Body { carry: Carry::Across, ..Default::default() });
        let id = arrange::strap_piece(&p).unwrap().id.clone();
        arrange::set_length(p.pieces.iter_mut().find(|q| q.id == id).unwrap(), 500.0);
        let s = Sim::new(&p, SimSpec { resolution: 200, ..Default::default() }).unwrap();
        assert_eq!(s.worn()[0].verdict, "short");
    }
}
