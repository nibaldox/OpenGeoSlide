//! Errors of the wall document (contract §5). `Display` starts with the error code, as in `ogs-core`.

use std::fmt;

/// Error when reading or designing a wall document.
#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum WallError {
    /// The document breaks a rule. `path` is the offending field; it is empty for the root.
    InvalidDocument { path: String, message: String },
    /// The text is not JSON. The payload is the parser message.
    Json(String),
}

impl fmt::Display for WallError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            WallError::InvalidDocument { path, message } if path.is_empty() => {
                write!(f, "InvalidDocument: {message}")
            }
            WallError::InvalidDocument { path, message } => {
                write!(f, "InvalidDocument: {path}: {message}")
            }
            WallError::Json(detail) => write!(f, "Json: el texto no es un JSON válido: {detail}"),
        }
    }
}
