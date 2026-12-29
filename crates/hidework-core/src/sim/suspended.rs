//! Interactive model for closed, padded zip bags with paired ring tabs and a clip-on strap.
//! The stitched sandwich moves as one elastic volume, with two flexible webbing runs over
//! an implicit shoulder support. Render vertices follow the volume and strap particles,
//! rather than looking for collisions between thousands of permanently nested surfaces.
//! All arrangement work is in mm. Dynamics are in SI, as in the full shell solver.

use super::*;
use crate::compute::ComputedProject;
use crate::model::{Face, Form, Piece};
use std::f64::consts::{FRAC_PI_2, PI};

const CORNERS: usize = 8;
const LINKS: usize = 10; // per free span of webbing
const ARC: usize = 12; // samples fixed to the shoulder
const N: usize = CORNERS + 2 * LINKS + ARC + 1;
const LAST: usize = N - 1;
type Nodes = [P3; N];

/// Barycentric attachment to the box corners, or to two adjacent strap nodes.
#[derive(Clone, Copy)]
enum Binding {
    Shell([f64; CORNERS]),
    Strap { a: usize, t: f64, across: f64 },
}

impl Binding {
    fn shell(p: P3, min: P3, size: P3) -> Self {
        let r = sub(p, min);
        let w = std::array::from_fn(|i| {
            (0..3)
                .map(|k| {
                    let t = r[k] / size[k];
                    if i & (1 << k) == 0 {
                        1. - t
                    } else {
                        t
                    }
                })
                .product()
        });
        Self::Shell(w)
    }

    fn eval(&self, x: &Nodes) -> P3 {
        match *self {
            Self::Shell(w) => (0..CORNERS).fold([0.; 3], |p, i| add(p, scale(x[i], w[i]))),
            Self::Strap { a, t, across } => {
                let d = sub(x[a + 1], x[a]);
                let side = [d[2], 0., -d[0]];
                add(add(x[a], scale(d, t)), scale(side, across / norm(side).max(1e-9)))
            }
        }
    }
    fn distribute(&self, mut f: impl FnMut(usize, f64)) {
        match self {
            Self::Shell(w) => {
                for (i, &v) in w.iter().enumerate() {
                    f(i, v);
                }
            }
            Self::Strap { a, t, .. } => {
                f(*a, 1. - t);
                f(*a + 1, *t);
            }
        }
    }
    fn move_by(&self, x: &mut Nodes, inv: &[f64; N], delta: P3) {
        let mut sum = 0.;
        self.distribute(|i, w| sum += w * w * inv[i]);
        if sum > 1e-9 {
            self.distribute(|i, w| x[i] = add(x[i], scale(delta, w * inv[i] / sum)));
        }
    }
}

pub(super) struct Rig {
    initial: Nodes,
    x: Nodes,
    prev: Nodes,
    inv: [f64; N],
    skin: Vec<Binding>,
    rings: [Binding; 2],
    hardware_len: [f64; 2],
    distances: Vec<(usize, usize, f64)>,
    pin_targets: std::collections::BTreeMap<String, (Binding, P3)>,
}

fn hardware(s: &Sim, kind: &str) -> Option<[usize; 2]> {
    s.info.hardware.iter().enumerate().filter_map(|(i, h)| (h.kind == kind).then_some(i)).collect::<Vec<_>>().try_into().ok()
}

fn mounted(s: &Sim, id: usize, at: Vec2, along: Vec2) -> Option<HardwareInfo> {
    let mut hw = s.info.hardware[id].clone();
    let p = s.info.pieces.iter().find(|p| p.id == hw.piece_id)?;
    let tris = p.index_start as usize / 3..(p.index_start + p.index_count) as usize / 3;
    hw.at = locate(at, &s.rest2d, &s.tris, tris.clone())?;
    hw.toward = locate(at + along, &s.rest2d, &s.tris, tris);
    Some(hw)
}

/// Trace the upper and lower halves of the actual stitch-line perimeter. All layers
/// share the same angular parameter, even when their physical radii differ.
fn band(f: &Form, top: bool, s: f64, across: f64, layer: f64) -> P3 {
    let r = f.corner_mm.min(f.width_mm / 2.).min(f.height_mm / 2.);
    let straight = f.width_mm / 2. - r;
    let u = s.abs() - straight;
    let theta = (u / r.max(1e-5)).clamp(0., FRAC_PI_2);
    let x = straight + u.min(0.) + (r + layer) * theta.sin();
    let z = r - (r + layer) * theta.cos() + (u - FRAC_PI_2 * r).max(0.);
    [s.signum() * x, if top { -across } else { across }, if top { f.height_mm - z } else { z }]
}

fn assembled_point(f: &Form, pc: &Piece, cp: &ComputedPiece, p: Vec2, world: P3) -> P3 {
    let place = pc.place.as_ref().unwrap();
    let b = cp.bounds;
    let layer = place.layer_mm;
    let m = if pc.edges.iter().any(|e| e.stitched) { pc.stitch.margin_mm } else { 0. };
    let q = p - b.center();
    let (w, h, d) = (f.width_mm, f.height_mm, f.depth_mm);
    match place.face {
        Face::Front | Face::Back if (b.width() - 2. * m - w).abs() < 2. && (b.height() - 2. * m - h).abs() < 2. => {
            // The outside envelope is the stitch line. Allowances are bound inside.
            let r = f.corner_mm.min(w / 2.).min(h / 2.);
            let center = v((w / 2. - r).max(0.), (h / 2. - r).max(0.));
            let delta = v((q.x.abs() - center.x).max(0.), (q.y.abs() - center.y).max(0.));
            let inset = m * (delta.len() / (r + m).max(1.)).min(1.);
            let shift = delta.normalized() * inset;
            let sign = if place.face == Face::Front { 1. } else { -1. };
            let crown = (1. - (2. * q.x / b.width()).powi(2)) * (1. - (2. * q.y / b.height()).powi(2));
            [
                sign * (q.x - shift.x * q.x.signum() + place.offset.x),
                -sign * (d / 2. + layer + 2.25 * crown),
                h / 2. - q.y + shift.y * q.y.signum() - place.offset.y,
            ]
        }
        Face::WrapSides | Face::StrapSides => {
            let top = place.face == Face::StrapSides;
            let along = q.x * (1. - 2. * m / b.width()) + place.offset.x;
            let across = if !cp.folds.is_empty() {
                // Folded zipper guard tucked under the opening at the front seam.
                d / 2. - (b.height() / 2. - q.y.abs() - m).max(0.)
            } else {
                q.y * (1. - 2. * m / b.height())
            };
            let half = w / 2. + h / 2. + (FRAC_PI_2 - 2.) * f.corner_mm;
            let u = if m > 0. && (b.width() - 2. * m - half * 2.).abs() < 1. {
                along * half * 2. / (b.width() - 2. * m)
            } else {
                along
            };
            let puff = if layer > 0. { 0.85 * (1. - (2. * across / d).powi(2)) } else { 0. };
            band(f, top, u, across + place.offset.y, layer + puff)
        }
        _ => world,
    }
}

fn box_stitches(s: &mut Sim, cp: &ComputedPiece, pi: &PieceInfo) {
    let Some(mark) = cp.marks.iter().find(|m| m.text.eq_ignore_ascii_case("x")) else { return };
    let r = mark.size * 0.5;
    let corners = [v(-r.x, -r.y), v(r.x, -r.y), v(r.x, r.y), v(-r.x, r.y)].map(|p| p + mark.center);
    let b = cp.bounds;
    if r.x <= 0. || r.y <= 0. || corners.iter().any(|p| p.x < b.min.x || p.y < b.min.y || p.x > b.max.x || p.y > b.max.y) {
        return;
    }
    let tri = pi.index_start as usize / 3..(pi.index_start + pi.index_count) as usize / 3;
    for seq in [&[0, 1, 2, 3, 0][..], &[0, 2], &[1, 3]] {
        let mut holes = vec![];
        for pair in seq.windows(2) {
            let pts = [corners[pair[0]], corners[pair[1]]];
            let n = (pts[0].dist(pts[1]) / 3.).round().min(256.) as usize + 1;
            for pt in spread(&pts, n.max(2)).into_iter().skip(usize::from(!holes.is_empty())) {
                if let Some(at) = locate(pt, &s.rest2d, &s.tris, tri.clone()) {
                    holes.push(at)
                }
            }
        }
        s.info.stitches.push(StitchLine {
            piece_id: pi.id.clone(),
            closed: false,
            holes,
            kind: StitchKind::Lockstitch,
            lace: false,
            wraps_edge: false,
            edge: vec![],
            hidden: vec![],
            row: 0,
        });
    }
}

/// Only close the envelope when its actual sewn edges describe a complete case.
/// Extra exposed panels, missing end seams and a form incompatible with the cut
/// dimensions must be left to the independent cloth solver.
pub(super) fn shell_panels<'a>(project: &'a Project, computed: &ComputedProject, spec: &SimSpec) -> Option<[&'a Piece; 4]> {
    if !spec.interactive || project.body.is_some() || !spec.pieces.is_empty() || !spec.props.is_empty() || spec.fold_angle_deg < 179.9 {
        return None;
    }
    let f = project.form.as_ref()?;
    if f.round || f.width_mm <= 0. || f.depth_mm <= 0. || f.height_mm <= 0. {
        return None;
    }
    let mut outer = Vec::new();
    let mut tabs = Vec::new();
    let mut strap = None;
    for p in &project.pieces {
        let pl = p.place.as_ref()?;
        if !matches!(pl.face, Face::Front | Face::Back | Face::WrapSides | Face::StrapSides) {
            return None;
        }
        if p.hardware.iter().any(|h| h.kind == "d-ring") {
            tabs.push(p);
        } else if p.hardware.iter().any(|h| h.kind == "swivel-clasp") {
            if strap.is_some()
                || pl.face != Face::StrapSides
                || !p.folds.is_empty()
                || p.hardware.iter().filter(|h| h.kind == "swivel-clasp").count() != 2
            {
                return None;
            }
            strap = Some(p);
        } else if pl.layer_mm >= 0. {
            outer.push(p);
        }
    }
    if outer.len() != 4
        || tabs.len() != 2
        || strap.is_none()
        || f.corner_mm < 0.
        || 2. * f.corner_mm > f.width_mm.min(f.height_mm)
    {
        return None;
    }
    let panel = |side| {
        let p = outer.iter().copied().find(|p| p.place.as_ref().unwrap().face == side)?;
        let b = computed.pieces.iter().find(|c| c.id == p.id)?.bounds;
        let margin = p.stitch.margin_mm;
        let (w, h) = match side {
            Face::Front | Face::Back => (f.width_mm, f.height_mm),
            _ => (f.width_mm + f.height_mm + (PI - 4.) * f.corner_mm, f.depth_mm),
        };
        (p.folds.is_empty()
            && p.edges.iter().all(|e| e.stitched)
            && p.place.as_ref()?.offset.len() < 0.5
            && (b.width() - 2. * margin - w).abs() < 1.
            && (b.height() - 2. * margin - h).abs() < 1.)
            .then_some(p)
    };
    let ends = [panel(Face::Front)?, panel(Face::Back)?];
    let top = panel(Face::StrapSides)?;
    let bottom = panel(Face::WrapSides)?;
    if !top.hardware.iter().any(|h| h.kind == "zipper") || top.edges.len() != 4 || bottom.edges.len() != 4 {
        return None;
    }
    let joins = |a: &Piece, b: &Piece, edge: usize| {
        project.joins.iter().find_map(|j| {
            let (u, v) = if j.a.piece_id == a.id { (&j.a, &j.b) } else { (&j.b, &j.a) };
            (u.piece_id == a.id && v.piece_id == b.id && u.edges == [edge] && !v.edges.is_empty()).then_some(&v.edges)
        })
    };
    for e in [1, 3] {
        if *joins(top, bottom, e)? != [e] {
            return None;
        }
    }
    for (i, side) in ends.iter().enumerate() {
        let mut edges = joins(top, side, 2 - 2 * i)?.clone();
        edges.extend(joins(bottom, side, 2 * i)?);
        edges.sort_unstable();
        if !edges.into_iter().eq(0..side.edges.len()) {
            return None;
        }
    }
    for tab in tabs {
        let side = ends.iter().find(|p| p.place.as_ref().unwrap().face == tab.place.as_ref().unwrap().face)?;
        if tab.folds.len() != 1
            || !project.joins.iter().any(|j| j.onto_face() && j.a.piece_id == tab.id && j.b.piece_id == side.id)
        {
            return None;
        }
    }
    Some([ends[0], ends[1], top, bottom])
}

impl Rig {
    pub(super) fn build(s: &mut Sim, project: &Project, computed: &ComputedProject, panels: [&Piece; 4]) -> Option<Self> {
        let f = project.form.as_ref()?;
        if s.info.pieces.len() != project.pieces.len() || s.info.seams != project.joins.len() {
            return None;
        }
        let mut rings = hardware(s, "d-ring")?;
        let mut hooks = hardware(s, "swivel-clasp")?;
        let strap = &s.info.hardware[hooks[0]].piece_id;
        let cp_for = |id: &str| computed.pieces.iter().find(|c| c.id == id);
        let web = cp_for(strap)?;
        let width = web.bounds.height();
        let hw_at = |i: usize| {
            let a = &s.info.hardware[i].at;
            s.rest2d[s.tris[a.tri as usize][0]] * a.bary[0] as f64
                + s.rest2d[s.tris[a.tri as usize][1]] * a.bary[1] as f64
                + s.rest2d[s.tris[a.tri as usize][2]] * a.bary[2] as f64
        };
        // The span is measured between the two marked hook bars. Cloth outside
        // them is doubled back. Its mass remains in the webbing, not its length.
        hooks.sort_by(|a, b| hw_at(*b).x.total_cmp(&hw_at(*a).x));
        let length = hw_at(hooks[0]).x - hw_at(hooks[1]).x;
        if width <= 0. || length < 5. * width || length > web.bounds.width() + 0.01 || !length.is_finite() {
            return None;
        }
        let base = 10. + s.spec.lift_mm;
        let size = mm([f.width_mm, f.depth_mm, f.height_mm]);
        let min = [-size[0] / 2., -size[1] / 2., base * 0.001];
        let mut nodes = [[0.; 3]; N];
        for (i, p) in nodes[..CORNERS].iter_mut().enumerate() {
            for k in 0..3 {
                p[k] = min[k] + if i & (1 << k) == 0 { 0. } else { size[k] };
            }
        }
        let mut skin = vec![Binding::Shell([0.; 8]); s.x.len()];
        let mut eyes = [[0.; 3]; 2];
        let mut hardware_len = [0.; 2];
        let mut stitches = vec![];
        let mut ring_centres = vec![];
        for pi in &s.info.pieces {
            let pc = project.piece(&pi.id)?;
            let cp = cp_for(&pi.id)?;
            if &pi.id == strap {
                continue;
            }
            let frame = arrange::frame(project, pc, cp);
            let tab_id = rings.iter().find(|&&r| s.info.hardware[r].piece_id == pi.id);
            let mut anchor = None;
            if let Some(&id) = tab_id {
                let fold = cp.folds.first()?;
                if fold.orientation != crate::model::Orientation::Horizontal {
                    return None;
                }
                let mid = v(cp.bounds.center().x, fold.at + fold.shift_mm * 0.5);
                let side = if pc.place.as_ref()?.face == Face::Back { 1. } else { -1. };
                let tail = frame.map([mid.x, cp.bounds.max.y, 0.]);
                let centre = [
                    tail[0],
                    side * (f.depth_mm / 2. + cp.thickness_mm * 2.5 + 1.),
                    tail[2] + cp.bounds.max.y - mid.y - fold.shift_mm / 2. + base,
                ];
                ring_centres.push((id, mid, mm(centre)));
                anchor = Some((centre, side, mid));
                stitches.push((pi.clone(), cp));
            }
            for i in pi.vertex_start as usize..(pi.vertex_start + pi.vertex_count) as usize {
                let p = s.rest2d[i];
                let world = if let Some((c, side, mid)) = anchor {
                    // Two returns straddle the ring bar. Keep the outside leg exposed.
                    let q = p - mid;
                    let r = cp.folds[0].shift_mm / PI;
                    let angle = (q.y / r.max(0.01)).clamp(-FRAC_PI_2, FRAC_PI_2);
                    // Behind the bar the two layers come together against the panel.
                    let t = ((q.y.abs() - r * FRAC_PI_2) / 20.).clamp(0., 1.);
                    let close = (r - 0.5 * cp.thickness_mm).max(0.) * t;
                    [
                        c[0] + side * q.x,
                        c[1] - side * (close + (r - close) * angle.sin()),
                        c[2] + r * angle.cos() - (q.y.abs() - r * FRAC_PI_2).max(0.),
                    ]
                } else {
                    let mut at = assembled_point(f, pc, cp, p, frame.map([p.x, p.y, 0.]));
                    at[2] += base;
                    at
                };
                skin[i] = Binding::shell(mm(world), min, size);
            }
        }
        if ring_centres.len() != 2 {
            return None;
        }
        ring_centres.sort_by(|a, b| a.2[0].total_cmp(&b.2[0]));
        let mut ring_bindings = [Binding::Shell([0.; 8]); 2];
        for (k, &(id, _, at)) in ring_centres.iter().enumerate() {
            rings[k] = id;
            ring_bindings[k] = Binding::shell(at, min, size);
            // Bar to bow of a D-ring, plus the working reach of a swivel.
            hardware_len[k] = (0.9 * s.info.hardware[id].diameter_mm + 1.75 * s.info.hardware[hooks[k]].diameter_mm) * 0.001;
            eyes[k] = add(at, [0., 0., hardware_len[k]]);
        }
        let gap = norm(sub(eyes[1], eyes[0]));
        let radius = (gap * 1.8).min(length * 0.0001);
        if gap < width * 0.001 || length * 0.001 < 2. * gap + PI * radius {
            return None;
        }
        let span = (length * 0.001 - PI * radius) / 2.;
        let mid = scale(add(eyes[0], eyes[1]), 0.5);
        let rise = (span * span - (radius - gap / 2.).powi(2)).max(0.).sqrt();
        for i in 0..=ARC {
            let a = PI * i as f64 / ARC as f64;
            nodes[CORNERS + LINKS + i] = add(mid, [-radius * a.cos(), 0., rise + radius * a.sin()]);
        }
        for j in 0..LINKS {
            let t = j as f64 / LINKS as f64;
            nodes[CORNERS + j] = add(eyes[0], scale(sub(nodes[CORNERS + LINKS], eyes[0]), t));
            nodes[LAST - j] = add(eyes[1], scale(sub(nodes[LAST - LINKS], eyes[1]), t));
        }
        let pi = s.info.pieces.iter().find(|p| &p.id == strap)?;
        let web_range = pi.vertex_start as usize..(pi.vertex_start + pi.vertex_count) as usize;
        let web_mass = s.mass[web_range.clone()].iter().sum::<f64>();
        let mass = s.mass.iter().sum::<f64>() - web_mass;
        let mut arc = [0.; N];
        for i in CORNERS + 1..N {
            arc[i] = arc[i - 1] + norm(sub(nodes[i], nodes[i - 1]));
        }
        for i in web_range {
            let p = s.rest2d[i];
            let u = (web.bounds.max.x - p.x) / web.bounds.width() * arc[LAST];
            let a = (CORNERS + 1..N).find(|&k| arc[k] > u).unwrap_or(LAST) - 1;
            skin[i] = Binding::Strap {
                a,
                t: (u - arc[a]) / (arc[a + 1] - arc[a]).max(1e-9),
                across: (web.bounds.center().y - p.y) * 0.001,
            };
        }
        let mut inv = [0.; N];
        inv[..CORNERS].fill(CORNERS as f64 / mass.max(0.001));
        let mut distances = vec![];
        for i in 0..CORNERS {
            for j in 0..i {
                distances.push((i, j, norm(sub(nodes[i], nodes[j]))));
            }
        }
        for i in CORNERS..N {
            if i < CORNERS + LINKS || i > LAST - LINKS {
                inv[i] = (2 * LINKS) as f64 / web_mass.max(0.001);
            }
            if i > CORNERS {
                distances.push((i, i - 1, norm(sub(nodes[i], nodes[i - 1]))));
            }
        }
        let mut mounts = Vec::new();
        for k in 0..2 {
            let dx = if k == 0 { -1. } else { 1. };
            let at = v(if k == 0 { web.bounds.max.x } else { web.bounds.min.x }, web.bounds.center().y);
            mounts.push((rings[k], mounted(s, rings[k], ring_centres[k].1, v(4., 0.))?));
            mounts.push((hooks[k], mounted(s, hooks[k], at, v(0., 4. * dx))?));
        }
        // Commit only after the complete layout has been validated.
        for (edge, finish) in s.info.boundary.iter().zip(&mut s.info.boundary_finish) {
            let id = &s.info.pieces[s.piece_of[edge[0] as usize] as usize].id;
            if panels[..2].iter().any(|p| p.id == *id) {
                *finish = EdgeFinish::Bound;
            }
        }
        s.info.stitches.clear();
        s.info.decor.clear(); // bound margins and their sewing lines are inside the case
        for (pi, cp) in stitches {
            box_stitches(s, cp, &pi);
        }
        for (index, hw) in mounts {
            s.info.hardware[index] = hw;
        }
        s.rings.clear();
        s.info.rings.clear();
        s.info.strap_links = vec![[rings[0], hooks[0]], [rings[1], hooks[1]]];
        s.info.suspended = true;
        for (i, binding) in skin.iter().enumerate() {
            s.x[i] = binding.eval(&nodes);
        }
        s.start.clone_from(&s.x);
        s.prev.clone_from(&s.x);
        Some(Self {
            initial: nodes,
            x: nodes,
            prev: nodes,
            inv,
            skin,
            rings: ring_bindings,
            hardware_len,
            distances,
            pin_targets: Default::default(),
        })
    }

    pub(super) fn reset(&mut self) {
        self.x = self.initial;
        self.prev = self.initial;
        for (binding, target) in self.pin_targets.values_mut() {
            *target = binding.eval(&self.initial);
        }
    }

    pub(super) fn pin(&mut self, id: &str, vertex: usize) {
        let binding = self.skin[vertex];
        self.pin_targets.insert(id.to_owned(), (binding, binding.eval(&self.x)));
    }

    pub(super) fn unpin(&mut self, id: &str) {
        self.pin_targets.remove(id);
    }

    /// Nearby pins share most of their corner weights. Orthogonalize the shell
    /// equations so a later projection cannot undo an earlier pin. The eight
    /// corner masses are equal, so a Euclidean projection is sufficient.
    fn shell_pins(&self) -> Vec<([f64; CORNERS], P3)> {
        let mut points: Vec<([f64; CORNERS], P3)> = Vec::new();
        for &(binding, mut target) in self.pin_targets.values() {
            let Binding::Shell(mut w) = binding else { continue };
            for (u, at) in &points {
                let projection: f64 = w.iter().zip(u).map(|(a, b)| a * b).sum();
                for i in 0..CORNERS {
                    w[i] -= projection * u[i];
                }
                target = sub(target, scale(*at, projection));
            }
            let length = w.iter().map(|a| a * a).sum::<f64>().sqrt();
            if length > 1e-7 {
                points.push((w.map(|v| v / length), scale(target, 1. / length)));
                if points.len() == CORNERS {
                    break;
                }
            }
        }
        points
    }

    /// Predict under gravity and solve distances on the control volume and free spans.
    /// Only the small arc across the shoulder is supported. The bag is free to swing.
    pub(super) fn step(&mut self, s: &mut Sim) {
        s.time += DT;
        s.frame += 1;
        if s.still >= SLEEP_FRAMES {
            return;
        }
        let dt = DT / 4.;
        let mut force = [0.; N];
        for (_, _, vs) in &s.weights {
            for &(i, f) in vs {
                self.skin[i].distribute(|j, w| force[j] += f * w);
            }
        }
        let mut max_speed: f64 = 0.;
        let shell_pins = self.shell_pins();
        let web_pins: Vec<_> = self.pin_targets.values().filter(|(b, _)| matches!(b, Binding::Strap { .. })).collect();
        for _ in 0..4 {
            for i in 0..N {
                if self.inv[i] == 0. {
                    continue;
                }
                let v = sub(self.x[i], self.prev[i]);
                let delta = scale(v, (-DAMPING * dt).exp().min(VMAX * dt / norm(v).max(1e-10)));
                self.prev[i] = self.x[i];
                self.x[i] = add(self.x[i], delta);
                self.x[i][2] -= (G + (force[i] * self.inv[i]).clamp(-500., 500.)) * dt * dt;
            }
            if let Some(g) = &mut s.drag {
                let to = sub(g.target, g.at);
                g.at = add(g.at, scale(to, (HAND_SPEED * dt / norm(to).max(1e-9)).min(1.)));
            }
            for o in &mut s.objects {
                o.vel[2] -= G * dt;
                o.pos = add(o.pos, scale(o.vel, dt));
                // Rigid payloads contact the exterior of the closed case. Resolve the
                // deepest sample once, not once per overlapping lining or foam layer.
                let mut hit = None;
                let mut depth = 0.;
                for (k, b) in self.skin.iter().enumerate() {
                    if matches!(b, Binding::Strap { .. }) {
                        continue;
                    }
                    let rel = sub(b.eval(&self.x), o.pos);
                    let d = s.half_t[k] - sdf_shape(&o.spec.shape, rel);
                    if d > depth {
                        depth = d;
                        hit = Some((b, rel));
                    }
                }
                o.touching = hit.is_some();
                if let Some((b, rel)) = hit {
                    let n = gradient(|p| sdf_shape(&o.spec.shape, p), rel);
                    let mut inv = 0.;
                    b.distribute(|i, w| inv += self.inv[i] * w * w);
                    let share = 1. / (1. + inv * o.mass);
                    let dp = scale(n, depth * share);
                    o.pos = sub(o.pos, dp);
                    o.vel = sub(o.vel, scale(dp, 1. / dt));
                    b.move_by(&mut self.x, &self.inv, scale(n, depth * (1. - share)));
                }
                let floor = match o.spec.shape {
                    Shape::Sphere { radius } => radius * 0.001,
                    Shape::Box { size } => size[2] * 0.0005,
                    Shape::Cylinder { height, .. } => height * 0.0005,
                };
                if o.pos[2] < floor {
                    o.pos[2] = floor;
                    o.vel = [0.; 3];
                }
                max_speed = max_speed.max(norm(o.vel));
            }
            const ITERATIONS: usize = 12;
            for iteration in 0..ITERATIONS {
                if let Some(g) = &s.drag {
                    // Spread the same grip strength across the selected patch or
                    // whole piece, preserving each vertex's original offset.
                    let share = 1. / g.verts.len() as f64;
                    for &(i, offset) in &g.verts {
                        let b = self.skin[i];
                        let diff = sub(add(g.at, offset), b.eval(&self.x));
                        let gain = 0.12_f64.min(0.002 / norm(diff).max(1e-10));
                        b.move_by(&mut self.x, &self.inv, scale(diff, gain * share));
                    }
                }
                for &(i, j, length) in &self.distances {
                    let sum = self.inv[i] + self.inv[j];
                    if sum == 0. {
                        continue;
                    }
                    let d = sub(self.x[i], self.x[j]);
                    let delta = scale(d, (1. - length / norm(d).max(1e-10)) / sum);
                    self.x[i] = sub(self.x[i], scale(delta, self.inv[i]));
                    self.x[j] = add(self.x[j], scale(delta, self.inv[j]));
                }
                for (k, eye) in [CORNERS, LAST].into_iter().enumerate() {
                    let anchor = if k == 0 { eye + LINKS } else { eye - LINKS };
                    let ring = self.rings[k];
                    // Long-range tension prevents visible stretch along a loaded chain.
                    let reach = norm(sub(self.initial[eye], self.initial[anchor])) + self.hardware_len[k];
                    let d = sub(self.x[anchor], ring.eval(&self.x));
                    let len = norm(d);
                    if len > reach {
                        ring.move_by(&mut self.x, &self.inv, scale(d, 1. - reach / len));
                    }
                    let d = sub(self.x[eye], ring.eval(&self.x));
                    let delta = scale(d, 1. - self.hardware_len[k] / norm(d).max(1e-10));
                    let mut inv = 0.;
                    ring.distribute(|i, w| inv += w * w * self.inv[i]);
                    let share = inv / (inv + self.inv[eye]);
                    ring.move_by(&mut self.x, &self.inv, scale(delta, share));
                    self.x[eye] = sub(self.x[eye], scale(delta, 1. - share));
                }
                for p in &mut self.x[..CORNERS] {
                    p[2] = p[2].max(0.001);
                }
                for &(weights, at) in &shell_pins {
                    let b = Binding::Shell(weights);
                    let delta = sub(at, b.eval(&self.x));
                    b.move_by(&mut self.x, &self.inv, delta);
                }
                // A webbing edge rotates with its centreline. Refine overlapping
                // pins at the end of each substep, stopping below 1 micron.
                if !web_pins.is_empty() {
                    let passes = if iteration + 1 == ITERATIONS { 64 } else { 1 };
                    for _ in 0..passes {
                        let mut residual: f64 = 0.;
                        for (b, at) in &web_pins {
                            let delta = sub(*at, b.eval(&self.x));
                            residual = residual.max(norm(delta));
                            b.move_by(&mut self.x, &self.inv, delta);
                        }
                        if residual < 1e-6 {
                            break;
                        }
                    }
                }
            }
            for i in 0..N {
                max_speed = max_speed.max(norm(sub(self.x[i], self.prev[i])) / dt);
            }
        }
        for (p, b) in s.x.iter_mut().zip(&self.skin) {
            *p = b.eval(&self.x);
        }
        s.still = if max_speed < 0.003 && s.drag.is_none() { s.still + 1 } else { 0 };
        s.settled = s.still >= SLEEP_FRAMES;
    }
}
