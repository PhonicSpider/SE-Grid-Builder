//! Conveyor ports: where a block can be joined to the conveyor network.
//!
//! The game marks every port inside the block's own model with a named point
//! (a "dummy"). We read those names and positions from the player's install:
//!   detector_conveyor_*, detector_conveyorline_*                large port
//!   detector_conveyor_small_*, detector_conveyorline_small_*    small port
//!   ..._in_* and ..._out_*                                      one-way (sorters)
//! Names containing "section" mark something else and are not ports.

use std::path::Path;

use serde::Serialize;

use crate::mwm;

/// Which way things can move through a port.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PortFlow {
    /// Both into and out of the block (nearly every port).
    Both,
    /// Only into the block (a sorter's intake).
    In,
    /// Only out of the block (a sorter's exit).
    Out,
}

/// One port, described in the block's own axes (x right, y up, z backward).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Port {
    /// The grid cell inside the block, counted from its lowest corner.
    pub cell: [i32; 3],
    /// The side of that cell the port is on, as a unit step such as [0, 1, 0].
    pub face: [i32; 3],
    pub small: bool,
    pub flow: PortFlow,
}

/// A marker this far from the middle (as a share of half the block's size) is on a face.
const MINIMUM_FACE_SHARE: f32 = 0.5;
/// Markers sit on the surface; they are pulled this far in before finding their cell.
const INWARD_METERS: f32 = 0.1;

/// Turns a model's named points into ports. `size` is the block's size in cells,
/// `offset` the block definition's model offset in meters.
pub fn ports_from_markers(
    markers: &[(String, [f32; 3])],
    size: [i32; 3],
    cell_meters: f32,
    offset: [f32; 3],
) -> Vec<Port> {
    let mut ports: Vec<Port> = Vec::new();
    if size.iter().any(|&cells| cells < 1) {
        return ports;
    }
    // Half the block's size in meters along each axis.
    let half = size.map(|cells| cells as f32 * cell_meters / 2.0);

    for (name, position) in markers {
        let name = name.to_ascii_lowercase();
        if !name.starts_with("detector_conveyor") || name.contains("section") {
            continue;
        }
        let mut point = [position[0] + offset[0], position[1] + offset[1], position[2] + offset[2]];
        if point.iter().any(|number| !number.is_finite()) {
            continue;
        }
        // The face is on the axis where the point is closest to the block's surface.
        let share = |axis: usize| point[axis].abs() / half[axis];
        let mut axis = 0;
        for candidate in 1..3 {
            if share(candidate) > share(axis) {
                axis = candidate;
            }
        }
        if share(axis) < MINIMUM_FACE_SHARE {
            continue;
        }
        let sign = if point[axis] < 0.0 { -1 } else { 1 };
        let mut face = [0; 3];
        face[axis] = sign;

        point[axis] -= sign as f32 * INWARD_METERS;
        let mut cell = [0; 3];
        for index in 0..3 {
            let counted = ((point[index] + half[index]) / cell_meters).floor() as i32;
            cell[index] = counted.clamp(0, size[index] - 1);
        }

        let small = name.contains("_small");
        let flow = if name.contains("_in_") {
            PortFlow::In
        } else if name.contains("_out_") {
            PortFlow::Out
        } else {
            PortFlow::Both
        };
        let port = Port { cell, face, small, flow };
        // Some models mark the same opening twice.
        if !ports.contains(&port) {
            ports.push(port);
        }
    }
    ports
}

/// Reads the ports of one block's model from the install.
pub fn load_ports(
    install: &Path,
    model: &str,
    size: [i32; 3],
    cube_size: &str,
    offset: [f32; 3],
) -> Result<Vec<Port>, String> {
    // One grid cell in meters.
    let cell_meters = if cube_size == "Small" { 0.5 } else { 2.5 };
    Ok(ports_from_markers(&mwm::marker_positions(install, model)?, size, cell_meters, offset))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::se1;

    fn markers(list: &[(&str, [f32; 3])]) -> Vec<(String, [f32; 3])> {
        list.iter().map(|(name, position)| (name.to_string(), *position)).collect()
    }

    /// Ports of a large-grid block with no model offset.
    fn large(list: &[(&str, [f32; 3])], size: [i32; 3]) -> Vec<Port> {
        ports_from_markers(&markers(list), size, 2.5, [0.0; 3])
    }

    fn port(cell: [i32; 3], face: [i32; 3], small: bool, flow: PortFlow) -> Port {
        Port { cell, face, small, flow }
    }

    #[test]
    fn a_straight_tube_has_ports_on_its_two_ends() {
        let ports = large(
            &[("detector_conveyorline_001", [0.0, -1.24, 0.0]), ("detector_conveyorline_002", [0.0, 1.24, 0.0])],
            [1, 1, 1],
        );
        assert_eq!(
            ports,
            vec![
                port([0, 0, 0], [0, -1, 0], false, PortFlow::Both),
                port([0, 0, 0], [0, 1, 0], false, PortFlow::Both),
            ]
        );
    }

    #[test]
    fn section_markers_are_not_ports() {
        let ports = large(
            &[("detector_conveyor_section_01", [1.24, 0.0, 0.0]), ("subpart_door", [0.0, 1.24, 0.0])],
            [1, 1, 1],
        );
        assert!(ports.is_empty());
    }

    #[test]
    fn small_markers_make_small_ports() {
        let ports = large(
            &[("detector_conveyor_small_1", [1.24, 0.0, 0.0]), ("detector_conveyorline_small_2", [-1.24, 0.0, 0.0])],
            [1, 1, 1],
        );
        assert_eq!(ports.iter().map(|port| port.small).collect::<Vec<_>>(), vec![true, true]);
    }

    #[test]
    fn a_sorter_has_one_way_ports() {
        let ports = large(
            &[
                ("detector_conveyorline_in_002", [0.0, 0.0, 1.01]),
                ("detector_conveyorline_out_005", [0.01, 0.0, -1.19]),
            ],
            [1, 1, 1],
        );
        assert_eq!(
            ports,
            vec![port([0, 0, 0], [0, 0, 1], false, PortFlow::In), port([0, 0, 0], [0, 0, -1], false, PortFlow::Out)]
        );
    }

    #[test]
    fn ports_of_a_tall_block_land_in_the_right_cell() {
        let ports = large(
            &[("detector_conveyor_001", [0.0, -1.25, 1.18]), ("detector_conveyor_002", [0.0, 2.43, 0.0])],
            [1, 2, 1],
        );
        assert_eq!(
            ports,
            vec![
                port([0, 0, 0], [0, 0, 1], false, PortFlow::Both),
                port([0, 1, 0], [0, 1, 0], false, PortFlow::Both),
            ]
        );
    }

    #[test]
    fn duplicate_markers_give_one_port() {
        let ports = large(
            &[("detector_conveyorline_001", [0.0, 1.24, 0.0]), ("detector_conveyorline_001jm", [0.0, 1.2, 0.0])],
            [1, 1, 1],
        );
        assert_eq!(ports.len(), 1);
    }

    #[test]
    fn broken_markers_and_sizes_give_no_ports() {
        assert!(large(&[("detector_conveyor_1", [f32::NAN, 0.0, 0.0])], [1, 1, 1]).is_empty());
        assert!(large(&[("detector_conveyor_1", [1.2, 0.0, 0.0])], [0, 1, 1]).is_empty());
    }

    #[test]
    fn real_models_give_the_expected_ports() {
        let install = se1::find_install().expect("not found");
        let catalog = se1::load_catalog(&install).expect("load failed");
        let ports_of = |file: &str| {
            let wanted = format!("/large/{}.mwm", file.to_lowercase());
            let block = catalog
                .blocks
                .iter()
                .find(|block| {
                    block.cube_size == "Large"
                        && block.model.as_deref().is_some_and(|model| model.to_lowercase().replace(char::from(92), "/").ends_with(&wanted))
                })
                .unwrap_or_else(|| panic!("no block uses {file}"));
            load_ports(&install, block.model.as_deref().unwrap(), block.size, &block.cube_size, block.model_offset)
                .expect("ports")
        };
        assert_eq!(ports_of("CargoContainer").len(), 4);
        assert_eq!(ports_of("ConveyorTube").len(), 2);
        let sorter = ports_of("ConveyorSorter");
        let mut flows: Vec<_> = sorter.iter().map(|port| port.flow).collect();
        flows.sort_by_key(|flow| *flow == PortFlow::Out);
        assert_eq!(flows, vec![PortFlow::In, PortFlow::Out]);
    }
}
