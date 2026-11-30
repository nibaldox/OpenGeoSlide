//! Design of anchored soldier-pile-and-lagging walls: the `.ogw.json` document, format v0.1 (contract MB).
//!
//! `parse` reads a document and applies the validation order of the contract (§5). `design` validates it again
//! and dispatches by `wall.type`; the calculation modules (`pressure`, `anchors`, `pile`, `design`, `sweep`) are
//! still sketches.

pub mod anchors;
pub mod catalog;
pub mod csv;
pub mod design;
pub mod earth;
pub mod error;
pub mod model;
pub mod num;
pub mod pile;
pub mod pressure;
pub mod report;
pub mod retaining;
pub mod seismic;
pub mod sheet_pile;
pub mod sweep;

use report::Report;

pub use error::WallError;
pub use model::{Document, SoldierPileDocument};

/// Crate version, as declared in `Cargo.toml`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Reads a document: JSON, root, identifying fields, schema by section and rules, in the order of §5.
pub fn parse(input: &str) -> Result<Document, WallError> {
    model::read(input)
}

/// Validates the document and runs the design of its type.
pub fn design(doc: &Document) -> Result<Report, WallError> {
    match doc {
        Document::SoldierPile(wall) => {
            wall.validate()?;
            design::run(wall)
        }
    }
}

/// `parse`, `design` and pretty JSON. The error is the `Display` of the `WallError`.
pub fn design_json(input: &str) -> Result<String, String> {
    let doc = parse(input).map_err(|e| e.to_string())?;
    let report = design(&doc).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&report).map_err(|e| e.to_string())
}
