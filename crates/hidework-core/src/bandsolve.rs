//! Sparse Cholesky for the per-piece implicit bending solve: reverse Cuthill-McKee ordering and
//! an envelope (profile) factor, which stores each row only from its first non-zero, so its cost
//! follows the mesh's real row widths rather than the widest one. The solve carries the x, y and
//! z right-hand sides together (one pass over the factor instead of three).

use std::collections::VecDeque;

pub struct Band3 {
    n: usize,
    /// Widest row (for reports).
    bw: usize,
    /// perm[k] = original index at position k.
    perm: Vec<u32>,
    /// Row k of L holds columns first[k] ..= k, stored from start[k].
    first: Vec<u32>,
    start: Vec<u32>,
    l: Vec<f64>,
    /// 1 / L(k, k).
    inv_diag: Vec<f64>,
}

fn rcm(n: usize, graph: &[Vec<usize>]) -> Vec<usize> {
    let mut order = Vec::with_capacity(n);
    let mut seen = vec![false; n];
    while order.len() < n {
        let start = (0..n).filter(|&i| !seen[i]).min_by_key(|&i| graph[i].len()).unwrap();
        let mut q = VecDeque::from([start]);
        seen[start] = true;
        while let Some(i) = q.pop_front() {
            order.push(i);
            let mut nb: Vec<usize> = graph[i].iter().copied().filter(|&j| !seen[j]).collect();
            nb.sort_by_key(|&j| graph[j].len());
            nb.dedup();
            for j in nb {
                if !seen[j] {
                    seen[j] = true;
                    q.push_back(j);
                }
            }
        }
    }
    order.reverse();
    order
}

impl Band3 {
    /// Factor a symmetric positive definite matrix given as entries (i, j, value); entries may
    /// repeat (they add) and either triangle may be given.
    pub fn factor(n: usize, entries: &[(usize, usize, f64)]) -> Result<Band3, String> {
        let mut graph = vec![Vec::new(); n];
        for &(i, j, _) in entries {
            if i != j {
                graph[i].push(j);
                graph[j].push(i);
            }
        }
        for g in graph.iter_mut() {
            g.sort_unstable();
            g.dedup();
        }
        let perm = rcm(n, &graph);
        let mut pos = vec![0usize; n];
        for (k, &i) in perm.iter().enumerate() {
            pos[i] = k;
        }
        // The envelope: each row from its leftmost entry (fill-in stays inside it).
        let mut first: Vec<usize> = (0..n).collect();
        for &(i, j, _) in entries {
            let (r, c) = if pos[i] >= pos[j] { (pos[i], pos[j]) } else { (pos[j], pos[i]) };
            first[r] = first[r].min(c);
        }
        let mut start = vec![0usize; n + 1];
        for r in 0..n {
            start[r + 1] = start[r] + (r - first[r] + 1);
        }
        let mut l = vec![0.0; start[n]];
        for &(i, j, v) in entries {
            let (r, c) = if pos[i] >= pos[j] { (pos[i], pos[j]) } else { (pos[j], pos[i]) };
            l[start[r] + (c - first[r])] += v;
        }
        let mut inv_diag = vec![0.0; n];
        for i in 0..n {
            let ri = start[i] - first[i];
            for j in first[i]..=i {
                let rj = start[j] - first[j];
                let k0 = first[i].max(first[j]);
                let mut s = l[ri + j];
                for k in k0..j {
                    s -= l[ri + k] * l[rj + k];
                }
                if i == j {
                    if s <= 0.0 || !s.is_finite() {
                        return Err("bending matrix is not positive definite".into());
                    }
                    l[ri + i] = s.sqrt();
                    inv_diag[i] = 1.0 / l[ri + i];
                } else {
                    l[ri + j] = s * inv_diag[j];
                }
            }
        }
        let bw = (0..n).map(|r| r - first[r]).max().unwrap_or(0);
        Ok(Band3 {
            n,
            bw,
            perm: perm.into_iter().map(|p| p as u32).collect(),
            first: first.into_iter().map(|f| f as u32).collect(),
            start: start.into_iter().map(|s| s as u32).collect(),
            l,
            inv_diag,
        })
    }

    /// Size and widest row of the factor.
    pub fn shape(&self) -> (usize, usize) {
        (self.n, self.bw)
    }

    /// Solve A x = b for three right-hand sides at once (in place, original ordering).
    pub fn solve(&self, b: &mut [[f64; 3]]) {
        #[cfg(target_arch = "x86_64")]
        if std::arch::is_x86_feature_detected!("avx2") && std::arch::is_x86_feature_detected!("fma") {
            // Safety: the processor has both features.
            unsafe { self.solve_avx2(b) };
            return;
        }
        self.solve_portable(b);
    }

    /// The same solve compiled for processors with AVX2 and FMA, where one row entry updates x, y
    /// and z in a single instruction.
    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2,fma")]
    unsafe fn solve_avx2(&self, b: &mut [[f64; 3]]) {
        use std::arch::x86_64::*;
        let n = self.n;
        // Four wide, so each point fills one register (the fourth lane is unused).
        let mut y: Vec<[f64; 4]> = self.perm.iter().map(|&p| { let q = b[p as usize]; [q[0], q[1], q[2], 0.0] }).collect();
        for i in 0..n {
            let (f, s0) = (self.first[i] as usize, self.start[i] as usize);
            let row = &self.l[s0..s0 + (i - f)];
            let (done, rest) = y.split_at_mut(i);
            let ys = &done[f..];
            // Four running sums: one alone would wait on its own result every step.
            let mut acc = [_mm256_setzero_pd(); 4];
            let (rc, yc) = (row.chunks_exact(4), ys.chunks_exact(4));
            for (lv, yk) in rc.remainder().iter().zip(yc.remainder()) {
                acc[0] = _mm256_fmadd_pd(_mm256_set1_pd(*lv), _mm256_loadu_pd(yk.as_ptr()), acc[0]);
            }
            for (lv, yk) in rc.zip(yc) {
                for k in 0..4 {
                    acc[k] = _mm256_fmadd_pd(_mm256_set1_pd(lv[k]), _mm256_loadu_pd(yk[k].as_ptr()), acc[k]);
                }
            }
            let sum = _mm256_add_pd(_mm256_add_pd(acc[0], acc[1]), _mm256_add_pd(acc[2], acc[3]));
            let v = _mm256_mul_pd(_mm256_sub_pd(_mm256_loadu_pd(rest[0].as_ptr()), sum), _mm256_set1_pd(self.inv_diag[i]));
            _mm256_storeu_pd(rest[0].as_mut_ptr(), v);
        }
        for i in (0..n).rev() {
            let (f, s0) = (self.first[i] as usize, self.start[i] as usize);
            let row = &self.l[s0..s0 + (i - f)];
            let (before, rest) = y.split_at_mut(i);
            let xi = _mm256_mul_pd(_mm256_loadu_pd(rest[0].as_ptr()), _mm256_set1_pd(self.inv_diag[i]));
            _mm256_storeu_pd(rest[0].as_mut_ptr(), xi);
            for (lv, yk) in row.iter().zip(before[f..].iter_mut()) {
                let v = _mm256_fnmadd_pd(_mm256_set1_pd(*lv), xi, _mm256_loadu_pd(yk.as_ptr()));
                _mm256_storeu_pd(yk.as_mut_ptr(), v);
            }
        }
        for (&p, q) in self.perm.iter().zip(&y) {
            b[p as usize] = [q[0], q[1], q[2]];
        }
    }

    /// The solve for any processor.
    fn solve_portable(&self, b: &mut [[f64; 3]]) {
        let n = self.n;
        let mut y: Vec<[f64; 3]> = self.perm.iter().map(|&p| b[p as usize]).collect();
        for i in 0..n {
            let (f, s0) = (self.first[i] as usize, self.start[i] as usize);
            let mut s = y[i];
            for (lv, yk) in self.l[s0..s0 + (i - f)].iter().zip(&y[f..i]) {
                for c in 0..3 {
                    s[c] -= lv * yk[c];
                }
            }
            y[i] = s.map(|v| v * self.inv_diag[i]);
        }
        for i in (0..n).rev() {
            let xi = y[i].map(|v| v * self.inv_diag[i]);
            y[i] = xi;
            let (f, s0) = (self.first[i] as usize, self.start[i] as usize);
            for (lv, yk) in self.l[s0..s0 + (i - f)].iter().zip(y[f..i].iter_mut()) {
                for c in 0..3 {
                    yk[c] -= lv * xi[c];
                }
            }
        }
        for (&p, q) in self.perm.iter().zip(&y) {
            b[p as usize] = *q;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(n: usize, e: &[(usize, usize, f64)]) {
        let f = Band3::factor(n, e).unwrap();
        let xt: Vec<[f64; 3]> = (0..n).map(|i| [(i as f64 * 0.3).cos(), i as f64, -1.0]).collect();
        let mut b = vec![[0.0; 3]; n];
        for &(i, j, v) in e {
            for c in 0..3 {
                b[i][c] += v * xt[j][c];
                if i != j {
                    b[j][c] += v * xt[i][c];
                }
            }
        }
        let mut portable = b.clone();
        f.solve_portable(&mut portable);
        f.solve(&mut b);
        for i in 0..n {
            for c in 0..3 {
                assert!((b[i][c] - xt[i][c]).abs() < 1e-9, "{i} {c}");
                assert!((portable[i][c] - xt[i][c]).abs() < 1e-9, "portable {i} {c}");
            }
        }
    }

    #[test]
    fn solves_a_scrambled_chain() {
        let n = 30;
        let map: Vec<usize> = (0..n).map(|i| (i * 7) % n).collect();
        let mut e = vec![];
        for i in 0..n {
            e.push((map[i], map[i], 3.0));
            if i + 1 < n {
                e.push((map[i], map[i + 1], -1.0));
            }
        }
        assert!(Band3::factor(n, &e).unwrap().bw <= 2);
        check(n, &e);
    }

    #[test]
    fn solves_a_grid() {
        // A 2D grid Laplacian plus mass, scrambled.
        let (w, h) = (9, 7);
        let n = w * h;
        let id = |x: usize, y: usize| ((x + y * w) * 37) % n;
        let mut e = vec![];
        for y in 0..h {
            for x in 0..w {
                e.push((id(x, y), id(x, y), 5.0));
                if x + 1 < w {
                    e.push((id(x, y), id(x + 1, y), -1.0));
                }
                if y + 1 < h {
                    e.push((id(x, y), id(x, y + 1), -1.0));
                }
            }
        }
        check(n, &e);
    }
}
