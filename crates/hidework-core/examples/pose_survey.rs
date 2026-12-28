//! How well every template poses: does it settle, stay in shape, and hold still after a tug?
//! cargo run --release -p hidework-core --example pose_survey -- [resolution] [name filter]
use hidework_core::{sim::{Sim, SimSpec}, templates};
use std::{sync::Mutex, time::Instant};

type P = Vec<[f64; 3]>;
fn pts(s: &Sim) -> P { s.positions()[..s.info.rest.len() / 2 * 3].chunks_exact(3).map(|p| [p[0] as f64, p[1] as f64, p[2] as f64]).collect() }
/// Root mean square movement between two poses, their sideways drift taken out (mm).
fn moved(a: &P, b: &P) -> f64 {
    let n = a.len() as f64;
    let mut m = [0.0; 3];
    for (p, q) in a.iter().zip(b) { for c in 0..3 { m[c] += (q[c] - p[c]) / n; } }
    (a.iter().zip(b).map(|(p, q)| (0..3).map(|c| (q[c] - p[c] - m[c]).powi(2)).sum::<f64>()).sum::<f64>() / n).sqrt()
}
fn height(a: &P) -> f64 { a.iter().map(|p| p[2]).fold(f64::MIN, f64::max) }

fn main() {
    let mut a = std::env::args().skip(1);
    let res: usize = a.next().and_then(|x| x.parse().ok()).unwrap_or(300);
    let filter = a.next().unwrap_or_default();
    let ids: Vec<_> = templates::list().into_iter().map(|t| t.id.to_string()).filter(|i| i.contains(&filter)).collect();
    let next = Mutex::new(ids.into_iter());
    std::thread::scope(|sc| for _ in 0..4 { sc.spawn(|| loop {
        let Some(id) = next.lock().unwrap().next() else { break };
        let Some(p) = templates::by_id(&id).filter(|p| !p.pieces.is_empty()) else { continue };
        let Ok(mut s) = Sim::new(&p, SimSpec { resolution: res, interactive: true, ..Default::default() }) else { println!("{id}: does not build"); continue };
        let clock = Instant::now();
        let spent = |limit: f64| clock.elapsed().as_secs_f64() > limit;
        let x0 = pts(&s);
        let (mut rest, mut path, mut late, mut t, mut last) = (None, 0.0, 0.0, 0.0, x0.clone());
        while t < 4.0 && !spent(5.0) {
            s.step(9);
            t += 0.1;
            let x = pts(&s);
            late = moved(&last, &x) * 10.0; // mm/s
            path += late / 10.0;
            last = x;
            if s.metrics().settled { rest = Some(t); break; }
        }
        let speed = t / clock.elapsed().as_secs_f64();
        let x1 = pts(&s);
        let (undo1, cross1) = (s.recoveries(), s.crossings().len());
        // Tug the highest point 60 mm up and 40 mm sideways, hold, let go, and see where it ends.
        let v = (0..x1.len()).max_by(|&i, &j| x1[i][2].total_cmp(&x1[j][2])).unwrap();
        let to = [x1[v][0] + 40.0, x1[v][1], x1[v][2] + 60.0];
        for _ in 0..90 { let _ = s.drag(Some(v), to, 12.0); s.step(1); if spent(8.0) { break; } }
        let held = pts(&s);
        let _ = s.drag(None, to, 12.0);
        for _ in 0..180 { s.step(1); if spent(10.0) { break; } }
        let x2 = pts(&s);
        let rest = rest.map_or("never".into(), |t| format!("{t:.1}s"));
        println!("{id:<20} shape {:>6.1} path {path:>6.1} late {late:>6.1} mm/s high {:>3.0}>{:<3.0} rest {rest:<5} undo {undo1:>3} x {cross1:>3} | tug {:>5.1} after {:>6.1} undo {:>3} x {:>3} | {t:.1}s at {speed:.1}x",
            moved(&x0, &x1), height(&x0), height(&x1), moved(&x1, &held), moved(&x1, &x2), s.recoveries(), s.crossings().len());
    }); });
}
