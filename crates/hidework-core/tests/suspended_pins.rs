use hidework_core::{
    geom::v,
    model::Project,
    sim::{Sim, SimSpec},
};

fn sling() -> Sim {
    let p: Project = serde_json::from_str(include_str!("fixtures/sling.hidework")).unwrap();
    let s = Sim::new(
        &p,
        SimSpec {
            resolution: 300,
            interactive: true,
            ..Default::default()
        },
    )
    .unwrap();
    assert!(s.info.suspended);
    s
}

fn front(s: &Sim, x: f64, y: f64) -> usize {
    s.vertex_at("front", v(x, y)).unwrap()
}

fn xyz(s: &Sim, i: usize) -> [f64; 3] {
    let x = s.positions();
    std::array::from_fn(|k| x[3 * i + k] as f64)
}

fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    a.iter()
        .zip(b)
        .map(|(x, y)| (x - y).powi(2))
        .sum::<f64>()
        .sqrt()
}

#[test]
fn nearby_pins_remain_fixed_during_a_pull_and_can_be_released() {
    let mut s = sling();
    let a = front(&s, 40., 50.);
    let b = front(&s, 68., 50.);
    assert_ne!(a, b);
    let pa = xyz(&s, a);
    let pb = xyz(&s, b);
    s.pin("a", a).unwrap();
    s.pin("b", b).unwrap();
    let handle = front(&s, 86., 155.);
    let [x, y, z] = xyz(&s, handle);
    s.drag(Some(handle), [x + 55., y + 25., z + 10.], 12.)
        .unwrap();
    for _ in 0..6 {
        s.step(30);
        for (i, at) in [(a, pa), (b, pb)] {
            let drift = distance(at, xyz(&s, i));
            assert!(drift < 0.05, "pin {i} drifted {drift} mm");
        }
    }
    s.unpin("a").unwrap();
    s.remove("b").unwrap();
    s.step(60);
    assert!(distance(pa, xyz(&s, a)) > 5.);
    let pulled = xyz(&s, a);
    s.pin("a", a).unwrap();
    s.drag(None, [0.; 3], 0.).unwrap();
    s.step(60);
    assert!(distance(pulled, xyz(&s, a)) < 0.05);
    s.reset();
    s.step(30);
    assert!(distance(pa, xyz(&s, a)) < 0.05);
}

#[test]
fn whole_piece_drag_keeps_the_far_corner_closer_to_its_grab_offset() {
    let mut s = sling();
    let grip = front(&s, 20., 32.);
    let far = front(&s, 88., 152.);
    let p = xyz(&s, grip);
    let q = xyz(&s, far);
    let mut offset_error = |radius| {
        s.drag(None, [0.; 3], 0.).unwrap();
        s.reset();
        s.drag(Some(grip), [p[0], p[1] + 30., p[2] + 15.], radius)
            .unwrap();
        s.step(20);
        let a = xyz(&s, grip);
        let b = xyz(&s, far);
        assert!(a[1] > p[1] + 10., "grip did not follow the hand");
        if radius == f64::INFINITY {
            assert!(
                b[1] > q[1] + 10.,
                "whole-piece drag left the far corner behind"
            );
        }
        distance(b, std::array::from_fn(|k| a[k] + q[k] - p[k]))
    };
    let local = offset_error(12.);
    let shift = offset_error(f64::INFINITY);
    assert!(
        shift + 1. < local,
        "grip error in mm: local {local}, shift {shift}"
    );
}

#[test]
fn adjacent_webbing_pins_hold_when_the_bag_swings() {
    let mut s = sling();
    let a = s.vertex_at("strap", v(28., 0.)).unwrap();
    let b = s.vertex_at("strap", v(42., 20.)).unwrap();
    assert_ne!(a, b);
    let pa = xyz(&s, a);
    let pb = xyz(&s, b);
    s.pin("a", a).unwrap();
    s.pin("b", b).unwrap();
    let grip = front(&s, 44., 96.);
    let [x, y, z] = xyz(&s, grip);
    s.drag(Some(grip), [x + 48., y + 15., z + 20.], 12.)
        .unwrap();
    for _ in 0..6 {
        s.step(30);
        for (i, at) in [(a, pa), (b, pb)] {
            let drift = distance(at, xyz(&s, i));
            assert!(drift < 0.05, "pin {i} drifted {drift} mm");
        }
    }
}
