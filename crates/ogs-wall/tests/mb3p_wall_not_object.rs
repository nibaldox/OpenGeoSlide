//! MB3-E17 E17-1 (finding C3-7): a `wall` that is not an object.
//!
//! In the three versions a `wall` that is present and is not an object is rejected with the path `wall` and the text
//! the 0.1 already gave: `el documento no coincide con el esquema: invalid type: <type>, expected un objeto JSON`.
//! Before E17-1 the 0.2 and the 0.3 read it as the soldier pile, whose root schema answered with the empty path and a
//! field that misleads (`unknown field interface` in 0.2, `missing field pile` in 0.3). A `wall` that is absent stays as
//! it was: the schema reports the field that is missing.

use ogs_wall::{WallError, parse};
use serde_json::{Value, json};

const V01: &str = include_str!("data/fhwa_ejemplo_1.ogw.json");
const V02_RETAINING: &str = include_str!("data/craig_ejemplo_6_4.ogw.json");
const V02_EARTH: &str = include_str!("data/kramer_ejemplo_11_1.ogw.json");
const V02_SHEET: &str = include_str!("data/das_tablestaca.ogw.json");
const V03: &str = include_str!("data/mb3e_fhwa_ejemplo_1.ogw.json");

/// Every version and type of the format, by name.
fn documents() -> [(&'static str, &'static str); 5] {
    [
        ("0.1 soldier_pile_lagging", V01),
        ("0.2 cantilever_retaining", V02_RETAINING),
        ("0.2 earth_thrust", V02_EARTH),
        ("0.2 cantilever_sheet_pile", V02_SHEET),
        ("0.3 anchored_wall", V03),
    ]
}

/// The value of `wall` and the text the engine gives for it (`serde_json` names the type).
fn not_objects() -> [(Value, &'static str); 5] {
    [
        (
            json!(5),
            "invalid type: integer `5`, expected un objeto JSON",
        ),
        (
            json!("x"),
            "invalid type: string \"x\", expected un objeto JSON",
        ),
        (json!([]), "invalid type: sequence, expected un objeto JSON"),
        (Value::Null, "invalid type: null, expected un objeto JSON"),
        (
            json!(true),
            "invalid type: boolean `true`, expected un objeto JSON",
        ),
    ]
}

fn with_wall(text: &str, wall: Option<Value>) -> String {
    let mut doc: Value = serde_json::from_str(text).expect("el ejemplo es JSON");
    match wall {
        Some(value) => doc["wall"] = value,
        None => {
            doc.as_object_mut().unwrap().remove("wall");
        }
    }
    serde_json::to_string(&doc).expect("un Value siempre se serializa")
}

fn invalid(text: &str) -> (String, String) {
    match parse(text) {
        Err(WallError::InvalidDocument { path, message }) => (path, message),
        Err(other) => panic!("se esperaba InvalidDocument y llegó {other}"),
        Ok(_) => panic!("el documento no debía leerse"),
    }
}

#[test]
fn the_examples_are_valid() {
    for (name, text) in documents() {
        parse(text).unwrap_or_else(|e| panic!("{name}: el ejemplo debía leerse: {e}"));
    }
}

#[test]
fn a_wall_that_is_not_an_object_is_rejected_with_the_path_wall() {
    for (name, text) in documents() {
        for (value, expected) in not_objects() {
            let (path, message) = invalid(&with_wall(text, Some(value.clone())));
            assert_eq!(path, "wall", "{name} con wall = {value}");
            assert_eq!(
                message,
                format!("el documento no coincide con el esquema: {expected}"),
                "{name} con wall = {value}"
            );
        }
    }
}

#[test]
fn the_text_is_the_one_of_version_0_1_in_every_version() {
    let texts_01: Vec<String> = not_objects()
        .into_iter()
        .map(|(value, _)| invalid(&with_wall(V01, Some(value))).1)
        .collect();
    for (name, text) in documents() {
        let texts: Vec<String> = not_objects()
            .into_iter()
            .map(|(value, _)| invalid(&with_wall(text, Some(value))).1)
            .collect();
        assert_eq!(texts, texts_01, "{name}");
    }
}

#[test]
fn the_error_prints_the_path_in_front() {
    let error = parse(&with_wall(V03, Some(json!(5)))).unwrap_err();
    assert_eq!(
        error.to_string(),
        "InvalidDocument: wall: el documento no coincide con el esquema: invalid type: integer `5`, expected un objeto JSON"
    );
}

#[test]
fn the_identifying_fields_are_still_checked_first() {
    // §5 of the MB contract: `format`, `version` and `units` come before the wall.
    for (name, text) in documents() {
        let mut doc: Value = serde_json::from_str(&with_wall(text, Some(json!(5)))).unwrap();
        doc["format"] = json!("otro");
        let (path, _) = invalid(&doc.to_string());
        assert_eq!(path, "format", "{name}");

        let mut doc: Value = serde_json::from_str(&with_wall(text, Some(json!(5)))).unwrap();
        doc["version"] = json!("9.9");
        let (path, _) = invalid(&doc.to_string());
        assert_eq!(path, "version", "{name}");

        let mut doc: Value = serde_json::from_str(&with_wall(text, Some(json!(5)))).unwrap();
        doc["units"] = json!("imperial");
        let (path, _) = invalid(&doc.to_string());
        assert_eq!(path, "units", "{name}");
    }
}

/// The control: a `wall` that is absent is left to the root schema, as before E17-1 (empty path, the field the schema
/// finds first). In 0.2 the types other than the soldier pile are read as it, so the field reported is another one.
#[test]
fn an_absent_wall_still_reports_what_the_schema_finds() {
    let expected = [
        ("0.1 soldier_pile_lagging", V01, "missing field `wall`"),
        (
            "0.2 cantilever_retaining",
            V02_RETAINING,
            "unknown field `interface`",
        ),
        ("0.2 earth_thrust", V02_EARTH, "unknown field `interface`"),
        (
            "0.2 cantilever_sheet_pile",
            V02_SHEET,
            "unknown field `design`",
        ),
        ("0.3 anchored_wall", V03, "missing field `wall`"),
    ];
    for (name, text, fragment) in expected {
        let (path, message) = invalid(&with_wall(text, None));
        assert_eq!(path, "", "{name}");
        assert!(
            message.starts_with("el documento no coincide con el esquema: ")
                && message.contains(fragment),
            "{name}: {message}"
        );
    }
}
