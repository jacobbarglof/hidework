//! Speed of the live 3D solver, per template and mesh detail.
//!
//! cargo run --release -p hidework-core --example simbench -- [seconds-per-case] [template or file.hidework ...]
//!
//! Each case sews the item for 60 frames, then times frames for a fixed wall-clock budget, so the
//! whole run is short however slow a case is. Real time is 90 frames per second.
use hidework_core::sim::{Sim, SimSpec};
use hidework_core::{model::Project, templates};
use std::time::{Duration, Instant};

fn load(src: &str) -> Project {
    match templates::by_id(src) {
        Some(p) => p,
        None => serde_json::from_str(&std::fs::read_to_string(src).expect("read project")).expect("parse project"),
    }
}

fn main() {
    let mut args = std::env::args().skip(1).peekable();
    let budget = args.peek().and_then(|a| a.parse::<f64>().ok()).inspect(|_| {
        args.next();
    });
    let budget = Duration::from_secs_f64(budget.unwrap_or(2.0));
    let mut names: Vec<String> = args.collect();
    if names.is_empty() {
        names = ["tote", "messenger", "card-wallet", "journal-cover"].map(String::from).to_vec();
    }
    println!("{:<14} {:>4} {:>6} {:>9} {:>7} {:>7} {:>8}  stages (ms per frame)", "item", "res", "verts", "build ms", "sew fps", "fps", "x real");
    for name in &names {
        let project = load(name);
        for res in [300usize, 550, 900] {
            let t = Instant::now();
            let mut sim = match Sim::new(&project, SimSpec { resolution: res, ..Default::default() }) {
                Ok(s) => s,
                Err(e) => {
                    println!("{name:<14} {res:>4} failed: {e}");
                    continue;
                }
            };
            let build = t.elapsed().as_secs_f64() * 1000.0;
            let verts = sim.positions().len() / 3;
            let timed = |sim: &mut Sim, most: usize| {
                let t = Instant::now();
                let mut n = 0;
                while n < most && t.elapsed() < budget {
                    sim.step(1);
                    n += 1;
                }
                n as f64 / t.elapsed().as_secs_f64()
            };
            let sew = timed(&mut sim, 60);
            let before = sim.timings();
            let t = Instant::now();
            let mut n = 0;
            // A gentle nudge every half second keeps the item from falling asleep.
            while t.elapsed() < budget {
                if n % 45 == 0 {
                    let props = sim.props().to_vec();
                    sim.set_props(props);
                }
                sim.step(1);
                n += 1;
            }
            let fps = n as f64 / t.elapsed().as_secs_f64();
            let stages: Vec<String> = sim
                .timings()
                .iter()
                .zip(&before)
                .take(9)
                .map(|(a, b)| (a.0, (a.1 - b.1) * 1000.0 / n as f64))
                .filter(|s| s.1 > 0.05)
                .map(|s| format!("{} {:.1}", s.0, s.1))
                .collect();
            if std::env::var_os("SIMBENCH_DETAIL").is_some() {
                let all = sim.timings();
                let of = |k: &str| all.iter().find(|t| t.0 == k).map_or(0.0, |t| t.1);
                let was = |k: &str| before.iter().find(|t| t.0 == k).map_or(0.0, |t| t.1);
                println!(
                    "    searches/frame {:.2}  points {:.2}/{:.2} ms  edges {:.2}/{:.2} ms (serial/threads)  pairs {} + {}  settled {}",
                    (of("searches") - was("searches")) / n as f64,
                    of("point search ms serial"),
                    of("point search ms threads"),
                    of("edge search ms serial"),
                    of("edge search ms threads"),
                    of("point pairs"),
                    of("edge pairs"),
                    sim.metrics().settled
                );
            }
            println!("{:<14} {res:>4} {verts:>6} {build:>9.0} {sew:>7.0} {fps:>7.0} {:>8.2}  {}", name.rsplit(['/', '\\']).next().unwrap(), fps / 90.0, stages.join(", "));
        }
    }
}
