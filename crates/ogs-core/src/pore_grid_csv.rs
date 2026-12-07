//! CSV import of a pressure grid (F10.4 and F10.10): the one reader behind `ogs pore-grid` and
//! `opengeoslide.pore_grid_from_csv`. STUB of the RED commit: the tests fail until the next commit.

use crate::model::{PoreGridSpec, PoreInterpolation, PoreOutside, PoreQuantity};

/// Largest CSV accepted, in bytes (the same cap as the web importer, `apps/web/src/io/csv.ts`).
pub const MAX_CSV_BYTES: usize = 2 * 1024 * 1024;

/// Parses `x,y,v` rows into the object of `water.pore_grids`. `Err` carries the Spanish reason.
pub fn parse_pore_grid_csv(
    _text: &str,
    _id: &str,
    _quantity: PoreQuantity,
    _interpolation: PoreInterpolation,
    _outside: PoreOutside,
) -> Result<PoreGridSpec, String> {
    unimplemented!("RED: parse_pore_grid_csv")
}

/// The same as [`parse_pore_grid_csv`] from the names written in the document, answering the JSON fragment.
pub fn pore_grid_csv_to_json(
    _text: &str,
    _id: &str,
    _quantity: &str,
    _interpolation: &str,
    _outside: &str,
) -> Result<String, String> {
    unimplemented!("RED: pore_grid_csv_to_json")
}
