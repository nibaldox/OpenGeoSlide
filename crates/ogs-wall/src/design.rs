//! Design of one alternative (contract MB-23 and the report of §4). A sketch; the M5 package fills in the body.

use crate::error::WallError;
use crate::model::SoldierPileDocument;
use crate::report::Report;

/// Runs the design of a validated soldier-pile document.
pub fn run(doc: &SoldierPileDocument) -> Result<Report, WallError> {
    let _ = doc;
    todo!("MB-M5")
}
