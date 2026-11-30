//! Rounding and grids (contract §2.5). The validation and the sweep share them.

/// Largest scaled value that is still tested as an integer; larger values fall under the decimal rule.
const MAX_SCALED: f64 = 1e15;
/// Maximum number of decimals of a grid.
const MAX_DECIMALS: i32 = 6;
/// Maximum number of values of one grid.
const MAX_GRID_VALUES: i64 = 10_000;

/// `⌈v/step − 1e-9⌉·step`: rounds `v` up to a multiple of `step`, without float noise.
pub fn ceil_step(v: f64, step: f64) -> f64 {
    ((v / step) - 1e-9).ceil() * step
}

/// `⌈v − 1e-12⌉`: a count of piles or strands.
pub fn ceil_count(v: f64) -> f64 {
    (v - 1e-12).ceil()
}

/// `x·10^d` as an integer, when it lies within `1e-9·max(1; |x·10^d|)` of one.
fn scaled_integer(x: f64, scale: f64) -> Option<i64> {
    let y = x * scale;
    if y.abs() >= MAX_SCALED {
        return None;
    }
    let r = y.round();
    if (y - r).abs() <= 1e-9 * y.abs().max(1.0) {
        Some(r as i64)
    } else {
        None
    }
}

/// Values of the grid `{from, to, step}` (§2.5), `(F + k·P) / 10^d` for `k = 0 … (T − F)/P`.
///
/// The errors are the messages of §5, in the order of its table.
pub fn grid(from: f64, to: f64, step: f64) -> Result<Vec<f64>, String> {
    if from > to {
        return Err("from debe ser menor o igual que to".to_string());
    }
    if step <= 0.0 {
        return Err("step debe ser mayor que 0".to_string());
    }
    let (scale, first, last, unit) = (0..=MAX_DECIMALS)
        .find_map(|d| {
            let scale = 10f64.powi(d);
            Some((
                scale,
                scaled_integer(from, scale)?,
                scaled_integer(to, scale)?,
                scaled_integer(step, scale)?,
            ))
        })
        .ok_or_else(|| "la grilla admite como máximo 6 decimales".to_string())?;
    if unit <= 0 || last < first {
        return Err("la grilla admite como máximo 6 decimales".to_string());
    }
    let span = last - first;
    if span % unit != 0 {
        return Err("to − from debe ser múltiplo de step".to_string());
    }
    let count = span / unit + 1;
    if count > MAX_GRID_VALUES {
        return Err("la grilla tiene más de 10000 alternativas".to_string());
    }
    Ok((0..count)
        .map(|k| (first + k * unit) as f64 / scale)
        .collect())
}
