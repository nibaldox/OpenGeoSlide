//! MB-E35: the role `"rigid_wall"` of a material (`materials[i].role`, format v0.9) and the informative warning
//! `rigid_wall_crossed`.
//!
//! The role does not change the physics: slices, strength, FS and counters are the ones of the same model without it.
//! It only adds the code [`RIGID_WALL_CROSSED`] to the `warnings` of every method whose result has at least one **soil**
//! base slice (a slice that is not [air](crate::methods::is_inert)) in a material with the role.
//!
//! The report carries the code, as every warning of this engine (the texts are the ones of each interface, contract E6).
//! [`crossing`] is the rule of the code made explicit, with the `path`, the name of the wall and the counts `{n}` and
//! `{m}` of its text: [`RigidWallCrossing::message`]. A consumer of the JSON report computes the same from
//! `results[k].slices[].material` (an index into `materials`) and the weight of each slice (zero in an air slice).

use crate::methods::is_inert;
use crate::model::Model;
use crate::slicer::Slice;

/// Code of the warning (stable identifier, contract E6).
pub const RIGID_WALL_CROSSED: &str = "rigid_wall_crossed";

/// The only value of `materials[i].role`.
pub const RIGID_WALL_ROLE: &str = crate::model::MaterialRole::RIGID_WALL;

/// What a method found when its surface goes through the rigid wall.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RigidWallCrossing {
    /// Index in `Model.materials` of the first material of the list with the role that has a soil base slice.
    pub material: usize,
    /// `name` of that material.
    pub name: String,
    /// `{n}`: soil bases in materials with the role (all of them, not only the named one).
    pub crossed: usize,
    /// `{m}`: soil bases of the method.
    pub total: usize,
}

impl RigidWallCrossing {
    /// `materials[i]` of the first material with the role that the surface crosses.
    pub fn path(&self) -> String {
        format!("materials[{}]", self.material)
    }

    /// The text of the warning (MB-E35.2).
    pub fn message(&self) -> String {
        format!(
            "La superficie pasa por el muro rígido «{}» ({} de {} bases): el FS de este método no vale para la estabilidad global; revise el modelo en el diseño de muros.",
            self.name, self.crossed, self.total
        )
    }
}

/// The crossing of the rigid wall by the base slices of a method, or `None` when no soil base is in a material with the
/// role (and always, in a model without a role).
pub fn crossing(model: &Model, slices: &[Slice]) -> Option<RigidWallCrossing> {
    let has_role = |index: usize| {
        model
            .materials
            .get(index)
            .is_some_and(|m| m.role.as_ref().is_some_and(|r| r.is_rigid_wall()))
    };
    if !model.materials.iter().any(|m| m.role.is_some()) {
        return None;
    }
    let mut total = 0;
    let mut crossed = 0;
    let mut first: Option<usize> = None;
    for slice in slices.iter().filter(|s| !is_inert(s)) {
        total += 1;
        if has_role(slice.material) {
            crossed += 1;
            first = Some(first.map_or(slice.material, |f| f.min(slice.material)));
        }
    }
    first.map(|material| RigidWallCrossing {
        material,
        name: model.materials[material].name.clone(),
        crossed,
        total,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn model(roles: &[bool]) -> Model {
        let materials: Vec<serde_json::Value> = roles
            .iter()
            .enumerate()
            .map(|(i, with_role)| {
                let mut m = serde_json::json!({
                    "id": format!("m{i}"), "name": format!("Material {i}"), "model": "mohr_coulomb",
                    "unit_weight": 20.0, "cohesion": 1.0, "friction_angle": 30.0
                });
                if *with_role {
                    m["role"] = serde_json::json!("rigid_wall");
                }
                m
            })
            .collect();
        serde_json::from_value(serde_json::json!({
            "format": "opengeoslide", "version": "0.9", "units": "SI", "materials": materials,
            "regions": [], "slope": {"direction": "right_to_left"}, "analysis": {"methods": ["bishop"], "slices": 50}
        }))
        .unwrap()
    }

    fn slice(material: usize, weight: f64, cohesion: f64) -> Slice {
        Slice {
            weight,
            cohesion,
            tan_phi: if weight > 0.0 { 0.5 } else { 0.0 },
            material,
            ..crate::slicer::ZERO_SLICE
        }
    }

    #[test]
    fn counts_the_soil_bases_and_names_the_first_material_of_the_list() {
        let model = model(&[false, true, true]);
        let slices = [
            slice(0, 5.0, 1.0),
            slice(2, 5.0, 1.0),
            slice(1, 5.0, 1.0),
            slice(2, 5.0, 1.0),
        ];
        let c = crossing(&model, &slices).unwrap();
        assert_eq!((c.material, c.crossed, c.total), (1, 3, 4));
        assert_eq!(c.path(), "materials[1]");
        assert!(c.message().contains("«Material 1» (3 de 4 bases)"));
    }

    #[test]
    fn an_air_slice_is_not_a_soil_base() {
        let model = model(&[false, true]);
        let slices = [slice(0, 5.0, 1.0), slice(1, 0.0, 0.0), slice(0, 5.0, 1.0)];
        assert_eq!(crossing(&model, &slices), None);
        let slices = [slice(1, 5.0, 1.0), slice(1, 0.0, 0.0), slice(0, 5.0, 1.0)];
        let c = crossing(&model, &slices).unwrap();
        assert_eq!((c.crossed, c.total), (1, 2));
    }

    #[test]
    fn no_role_no_slices_and_no_crossing_give_none() {
        assert_eq!(
            crossing(&model(&[false, false]), &[slice(1, 5.0, 1.0)]),
            None
        );
        assert_eq!(crossing(&model(&[true]), &[]), None);
        assert_eq!(
            crossing(&model(&[false, true]), &[slice(0, 5.0, 1.0)]),
            None
        );
    }
}
