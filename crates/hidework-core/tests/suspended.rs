use hidework_core::{
    model::Project,
    sim::{Sim, SimSpec},
};

fn sling() -> Project {
    serde_json::from_str(include_str!("fixtures/sling.hidework")).unwrap()
}

fn interactive() -> SimSpec {
    serde_json::from_str(r#"{"interactive":true, "resolution":300}"#).unwrap()
}

fn point(s: &Sim, id: &str, x: f64, y: f64) -> [f32; 3] {
    let i = s.vertex_at(id, hidework_core::geom::v(x, y)).unwrap();
    s.positions()[3 * i..3 * i + 3].try_into().unwrap()
}

#[test]
fn hung_sling_holds_its_shape_and_responds_to_a_pull() {
    let p = sling();
    let before = serde_json::to_value(&p).unwrap();
    let mut s = Sim::new(&p, interactive()).unwrap();
    assert_eq!(serde_json::to_value(&s.info).unwrap()["suspended"], true);
    assert_eq!(s.info.pieces.len(), p.pieces.len());
    assert_eq!(serde_json::to_value(&p).unwrap(), before);
    s.step(360);
    let a = point(&s, "back", 54., 10.);
    let b = point(&s, "back", 54., 174.);
    assert!(a[2] - b[2] > 135., "body collapsed: {a:?} {b:?}");
    for (x, id) in [(32., "tab1"), (76., "tab2")] {
        let tail = point(&s, id, 10., 16.);
        let patch = point(&s, "back", x, 38.);
        assert!((tail[2] - patch[2]).abs() < 10.0 && (tail[0] - patch[0]).abs() < 10.0, "{tail:?} vs {patch:?}");
    }
    let v = s.vertex_at("front", hidework_core::geom::v(54., 90.)).unwrap();
    let c = point(&s, "front", 54., 90.);
    s.drag(Some(v), [c[0] as f64 + 32., c[1] as f64, c[2] as f64 + 5.], 12.).unwrap();
    s.step(36);
    assert!(point(&s, "front", 54., 90.)[0] > c[0] + 15.);
    s.drag(None, [0.; 3], 0.).unwrap();
    s.step(180);
    assert!(s.positions().iter().all(|c| c.is_finite()));
    assert!((s.metrics().time_s - 6.4).abs() < 0.001);
    assert!(s.metrics().capacity_kg.is_none());
    s.reset();
    assert_eq!(s.positions(), Sim::new(&p, interactive()).unwrap().positions());
}

#[test]
fn incomplete_construction_never_gets_a_closed_shell() {
    let expect_full_cloth = |p: Project| {
        let s = Sim::new(&p, interactive()).unwrap();
        assert!(!s.info.suspended);
        assert!(s.info.strap_links.is_empty());
    };
    let mut p = sling();
    p.joins.retain(|j| j.id != "right");
    expect_full_cloth(p);
    let mut p = sling();
    p.joins.iter_mut().find(|j| j.id == "right").unwrap().a.edges = vec![3];
    expect_full_cloth(p);
    let mut p = sling();
    let mut pocket = p.piece("front").unwrap().clone();
    pocket.id = "unattached".into();
    p.pieces.push(pocket);
    expect_full_cloth(p);
    let mut p = sling();
    p.pieces.iter_mut().find(|p| p.id == "front").unwrap().edges.iter_mut().for_each(|e| e.stitched = false);
    expect_full_cloth(p);
    let mut p = sling();
    p.form.as_mut().unwrap().width_mm += 30.;
    expect_full_cloth(p);
    let mut p = sling();
    p.joins.iter_mut().find(|j| j.id == "anchor1").unwrap().b.piece_id = "front".into();
    expect_full_cloth(p);
}

#[test]
fn construction_drives_the_preview_independent_of_names_and_order() {
    let mut p = sling();
    p.name = "Sample".into();
    p.pieces.reverse();
    for pc in &mut p.pieces {
        pc.name = "Renamed".into();
        pc.id.insert(0, '_');
    }
    for j in &mut p.joins {
        j.a.piece_id.insert(0, '_');
        j.b.piece_id.insert(0, '_');
    }
    let s = Sim::new(&p, interactive()).unwrap();
    assert!(s.info.suspended);
    assert_eq!(s.info.strap_links.len(), 2);
    assert!(s.info.boundary_finish.iter().any(|f| *f == hidework_core::model::EdgeFinish::Bound));
    assert_eq!(s.info.stitches.len(), 6);
    let detailed = Sim::new(&p, SimSpec { interactive: false, ..interactive() }).unwrap();
    assert!(!detailed.info.suspended);
    let open = Sim::new(&p, SimSpec { fold_angle_deg: 90., ..interactive() }).unwrap();
    assert!(!open.info.suspended);
}

#[test]
fn changing_the_hook_spacing_changes_the_drop() {
    let mut p = sling();
    let height = |p: &Project| {
        let s = Sim::new(p, interactive()).unwrap();
        assert!(s.info.suspended);
        s.positions().chunks_exact(3).map(|a| a[2]).fold(f32::MIN, f32::max)
    };
    let initial = height(&p);
    p.pieces.iter_mut().find(|pc| pc.id == "strap").unwrap().hardware[1].at.x -= 160.;
    assert!((initial - height(&p) - 80.).abs() < 4.);
}

#[test]
fn both_hardware_links_stay_connected_during_motion() {
    let mut s = Sim::new(&sling(), interactive()).unwrap();
    let v = s.vertex_at("front", hidework_core::geom::v(54., 90.)).unwrap();
    let c = point(&s, "front", 54., 90.);
    s.drag(Some(v), [c[0] as f64 + 45., c[1] as f64 + 18., c[2] as f64 + 20.], 12.).unwrap();
    for i in 0..20 {
        if i == 5 {
            s.drag(None, [0.; 3], 0.).unwrap();
        }
        s.step(12);
        let xyz = s.positions();
        let pos = |k: usize| -> [f32; 3] {
            let a = &s.info.hardware[k].at;
            std::array::from_fn(|axis| {
                (0..3)
                    .map(|j| {
                        let vi = s.info.indices[3 * a.tri as usize + j] as usize;
                        xyz[3 * vi + axis] * a.bary[j]
                    })
                    .sum()
            })
        };
        for &[ring, hook] in &s.info.strap_links {
            let d = pos(ring).into_iter().zip(pos(hook)).map(|(x, y)| (x - y).powi(2)).sum::<f32>().sqrt();
            assert!((d - 53.).abs() < 4., "distance across linked hardware was {d} mm");
        }
    }
    s.step(1200);
    assert!(s.metrics().settled);
}
