//! Piecewise linear pressure diagrams (contract MB3 §3).
//!
//! A *diagram* is an ordered list of pieces `[z0, p0, z1, p1]` (depth and ordinate at each end, kPa). Steps are allowed
//! (two contiguous pieces with different ordinates at the same `z`) and there are no pieces of length 0. Every integral
//! is exact, because a piece is a trapezoid; it is the `PL` of `verification/wall/prototypes/mb3_proto.py`.

use std::cmp::Ordering;

/// One piece `[z0, p0, z1, p1]`.
pub type Piece = [f64; 4];

/// Slack of the comparisons of a depth with the ends of a piece, m (the same as the prototype).
const EDGE: f64 = 1e-12;

/// Which ordinate to take at a step.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side {
    /// The ordinate of the piece above the depth.
    Above,
    /// The ordinate of the piece below the depth.
    Below,
}

/// A piecewise linear diagram: disjoint pieces in increasing order of depth.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Diagram {
    pieces: Vec<Piece>,
}

/// The ordinate of a piece at depth `z` (the piece is linear).
fn ordinate(piece: &Piece, z: f64) -> f64 {
    let [z0, p0, z1, p1] = *piece;
    p0 + (p1 - p0) / (z1 - z0) * (z - z0)
}

impl Diagram {
    /// Builds a diagram from pieces in any order: drops the ones without length and sorts the rest by depth.
    pub fn new(pieces: impl IntoIterator<Item = Piece>) -> Self {
        let mut pieces: Vec<Piece> = pieces.into_iter().filter(|p| p[2] > p[0]).collect();
        pieces.sort_by(|a, b| {
            a.iter()
                .zip(b.iter())
                .map(|(x, y)| x.total_cmp(y))
                .find(|order| *order != Ordering::Equal)
                .unwrap_or(Ordering::Equal)
        });
        Self { pieces }
    }

    /// The pieces, in order of depth.
    pub fn pieces(&self) -> &[Piece] {
        &self.pieces
    }

    /// Whether the diagram has no piece.
    pub fn is_empty(&self) -> bool {
        self.pieces.is_empty()
    }

    /// Ordinates `(p(a⁺), p(b⁻))` of an interval that has no break inside; `(0, 0)` where there is no piece.
    pub fn interval(&self, a: f64, b: f64) -> (f64, f64) {
        let mid = 0.5 * (a + b);
        for piece in &self.pieces {
            if piece[0] - EDGE <= mid && mid <= piece[2] + EDGE {
                return (ordinate(piece, a), ordinate(piece, b));
            }
        }
        (0.0, 0.0)
    }

    /// The depths where a piece starts or ends, sorted and without repeats.
    pub fn breaks(&self) -> Vec<f64> {
        let mut zs: Vec<f64> = self.pieces.iter().flat_map(|p| [p[0], p[2]]).collect();
        zs.sort_by(f64::total_cmp);
        zs.dedup();
        zs
    }

    /// The part of each piece that falls inside `[a, b]`.
    pub fn clipped(&self, a: f64, b: f64) -> Vec<Piece> {
        self.pieces
            .iter()
            .filter_map(|piece| {
                let (u, v) = (a.max(piece[0]), b.min(piece[2]));
                (v > u).then(|| [u, ordinate(piece, u), v, ordinate(piece, v)])
            })
            .collect()
    }

    /// `∫ₐᵇ p dz`, kN/m.
    pub fn integral(&self, a: f64, b: f64) -> f64 {
        self.clipped(a, b)
            .iter()
            .map(|[u, pu, v, pv]| 0.5 * (pu + pv) * (v - u))
            .sum()
    }

    /// `∫ₐᵇ p(z)·(x₀ − z) dz`, kN·m/m: the moment of the pressure about the depth `x0` (positive when the pressure
    /// acts above `x0`).
    pub fn moment_about(&self, a: f64, b: f64, x0: f64) -> f64 {
        self.clipped(a, b)
            .iter()
            .map(|[u, pu, v, pv]| {
                let n = v - u;
                let i0 = 0.5 * (pu + pv) * n;
                let i1 = n * (pu * (2.0 * u + v) + pv * (u + 2.0 * v)) / 6.0;
                x0 * i0 - i1
            })
            .sum()
    }

    /// The ordinate at `z`; at a step, the one below or above it. Zero where there is no piece.
    pub fn at(&self, z: f64, side: Side) -> f64 {
        let mut found = self
            .pieces
            .iter()
            .filter(|p| p[0] - EDGE <= z && z <= p[2] + EDGE);
        let piece = match side {
            Side::Below => found.next_back(),
            Side::Above => found.next(),
        };
        piece.map_or(0.0, |p| ordinate(p, z))
    }

    /// The largest ordinate of the part inside `[a, b]`; 0 when there is none.
    pub fn max_ordinate(&self, a: f64, b: f64) -> f64 {
        self.clipped(a, b)
            .iter()
            .map(|[_, pu, _, pv]| pu.max(*pv))
            .reduce(f64::max)
            .unwrap_or(0.0)
    }

    /// The sum of diagrams: split at the union of the breaks of the parts.
    pub fn total(parts: &[&Diagram]) -> Diagram {
        let mut zs: Vec<f64> = parts.iter().flat_map(|p| p.breaks()).collect();
        zs.sort_by(f64::total_cmp);
        zs.dedup();
        let pieces = zs.windows(2).map(|w| {
            let (mut pa, mut pb) = (0.0, 0.0);
            for part in parts {
                let (u, v) = part.interval(w[0], w[1]);
                pa += u;
                pb += v;
            }
            [w[0], pa, w[1], pb]
        });
        Diagram::new(pieces)
    }
}
