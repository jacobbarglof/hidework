//! Measure solver throughput, excluding model construction, rendering and IPC.
//! cargo run --release -p hidework-core --example sim_bench -- crates/hidework-core/tests/fixtures/sling.hidework 300 45
//! Add --interactive to request viewport dynamics and --drag to keep the solver active.
use hidework_core::{
    geom::Vec2,
    model::{Face, Project},
    sim::{Sim, SimSpec},
    templates,
};
use std::{env, fs, time::Instant};

fn main() -> Result<(), String> {
    let mut args = env::args().skip(1);
    let input = args
        .next()
        .ok_or("expected a project path or template name")?;
    let mut spec = SimSpec {
        resolution: 300,
        ..Default::default()
    };
    let mut frames: usize = 90;
    let mut drag = false;
    {
        let mut numbers = [&mut spec.resolution, &mut frames].into_iter();
        for arg in args {
            match arg.as_str() {
                "--interactive" => spec.interactive = true,
                "--drag" => drag = true,
                _ => {
                    *numbers.next().ok_or("unexpected argument")? =
                        arg.parse().map_err(|_| "expected resolution or frames")?
                }
            }
        }
    }
    if frames == 0 {
        return Err("expected at least one frame".into());
    }
    let project: Project = match templates::by_id(&input) {
        Some(p) => p,
        None => serde_json::from_str(&fs::read_to_string(&input).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?,
    };
    let resolution = spec.resolution;
    let start = Instant::now();
    let mut s = Sim::new(&project, spec)?;
    println!(
        "{input}: resolution {resolution}, {} pieces, {} vertices, {} triangles, {:.1} ms build",
        s.info.pieces.len(),
        s.info.rest.len() / 2,
        s.info.indices.len() / 3,
        start.elapsed().as_secs_f64() * 1000.
    );
    println!(
        "solver: {}, drag: {drag}",
        if s.info.suspended {
            "suspended"
        } else {
            "full cloth"
        }
    );

    let handle = if drag {
        let piece = s
            .info
            .pieces
            .iter()
            .find(|pi| {
                project
                    .piece(&pi.id)
                    .and_then(|p| p.place.as_ref())
                    .is_some_and(|p| p.face == Face::Front)
            })
            .or(s.info.pieces.first())
            .ok_or("no cloth to drag")?;
        let start = 2 * piece.vertex_start as usize;
        let end = start + 2 * piece.vertex_count as usize;
        let centre = s.info.rest[start..end]
            .chunks_exact(2)
            .fold(Vec2::default(), |mut c, p| {
                c.x += p[0] as f64;
                c.y += p[1] as f64;
                c
            })
            * (1. / piece.vertex_count as f64);
        let vertex = s
            .vertex_at(&piece.id, centre)
            .ok_or("no front panel vertex")?;
        let x = s.positions();
        Some((
            vertex,
            [
                x[3 * vertex] as f64,
                x[3 * vertex + 1] as f64,
                x[3 * vertex + 2] as f64,
            ],
        ))
    } else {
        None
    };
    let mut peak_x = 0f64;
    let mut samples = vec![];
    for frame in 0..frames {
        let start = Instant::now();
        if let Some((vertex, [x, y, z])) = handle {
            let fraction = 0.5 - 0.5 * ((frame + 1) as f64 * std::f64::consts::TAU / 60.).cos();
            s.drag(
                Some(vertex),
                [x + 30. * fraction, y, z + 15. * fraction],
                12.,
            )?;
        }
        s.step(1);
        samples.push(start.elapsed().as_secs_f64());
        if let Some((vertex, [x, ..])) = handle {
            let dx = (s.positions()[3 * vertex] as f64 - x).abs();
            if !dx.is_finite() {
                return Err("non-finite drag position".into());
            }
            peak_x = peak_x.max(dx);
        } else if s.metrics().settled {
            // Avoid timing sleeping frames as free work.
            break;
        }
    }
    if drag {
        println!("peak horizontal travel: {peak_x:.2} mm");
    }
    let n = samples.len();
    let elapsed: f64 = samples.iter().sum();
    samples.sort_by(f64::total_cmp);
    let m = s.metrics();
    println!("{n} frames, {:.3}s simulated in {elapsed:.3}s: {:.2}x real time, {:.3} ms mean, {:.3} ms median, {:.3} ms p95, settled: {}",
        m.time_s, m.time_s/elapsed, elapsed*1000./n as f64, samples[n/2]*1000., samples[n*95/100]*1000., m.settled);
    if !s.info.suspended {
        for (key, val) in s.timings() {
            println!("{key:>25} {val:>10.5}");
        }
    }
    Ok(())
}
