//! Design of the walls of OpenGeoSlide: the anchored soldier-pile-and-lagging wall (`.ogw.json` v0.1 and v0.2, contract
//! MB, parts 1 and 2), the cantilever retaining wall, the earth thrust and the cantilever sheet pile (v0.2, P2.5).
//!
//! `parse` reads a document and applies the validation order of the contract (§5). `design` validates it again and
//! dispatches by `wall.type`: the soldier pile runs `design::run`; the three types of version 0.2 run `part2`, which
//! reads the calculation modules (`earth`, `seismic`, `retaining`, `sheet_pile`). The calculation modules of the
//! first part (`pressure`, `anchors`, `pile`, `design`, `sweep`) are used as they are.
//! The `anchored_wall` of version 0.3 (contract MB3) runs `anchored`, its own module: it does not use or change the
//! calculation of the 0.1 and the 0.2 (§0.3 of the contract).

pub mod anchored;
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

mod part2;

pub use error::WallError;
pub use model::{
    AnchoredDocument, Document, EarthThrustDocument, RetainingDocument, SheetPileDocument,
    SoldierPileDocument,
};
pub use report::Output;

/// Crate version, as declared in `Cargo.toml`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Reads a document: JSON, root, identifying fields, schema by section and rules, in the order of §5.
pub fn parse(input: &str) -> Result<Document, WallError> {
    model::read(input)
}

/// Validates the document and runs the design of its type: the report of `wall.type` (one `Output` variant each).
pub fn design(doc: &Document) -> Result<Output, WallError> {
    match doc {
        Document::SoldierPile(wall) => {
            wall.validate()?;
            Ok(Output::SoldierPile(design::run(wall)?))
        }
        Document::CantileverRetaining(wall) => {
            wall.validate()?;
            Ok(Output::Retaining(part2::retaining(wall)?))
        }
        Document::EarthThrust(wall) => {
            wall.validate()?;
            Ok(Output::EarthThrust(part2::earth_thrust(wall)?))
        }
        Document::CantileverSheetPile(wall) => {
            wall.validate()?;
            Ok(Output::SheetPile(part2::sheet_pile(wall)?))
        }
        Document::AnchoredWall(wall) => {
            wall.validate()?;
            Ok(Output::Anchored(anchored::run(wall)?))
        }
    }
}

/// `parse`, `design` and pretty JSON. The error is the `Display` of the `WallError`.
pub fn design_json(input: &str) -> Result<String, String> {
    let doc = parse(input).map_err(|e| e.to_string())?;
    let output = design(&doc).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&output).map_err(|e| e.to_string())
}
