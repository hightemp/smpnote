//! The program offers itself for text files but must never take them over.

use serde_json::Value;
use std::collections::BTreeSet;

fn associations(config: &str) -> Vec<Value> {
    let config: Value = serde_json::from_str(config).unwrap();
    config["bundle"]["fileAssociations"]
        .as_array()
        .unwrap()
        .clone()
}

fn extensions(associations: &[Value]) -> BTreeSet<String> {
    let all = associations
        .iter()
        .flat_map(|entry| entry["ext"].as_array().unwrap());
    all.map(|ext| ext.as_str().unwrap().to_owned()).collect()
}

const LINUX: &str = include_str!("../tauri.linux.conf.json");
const MACOS: &str = include_str!("../tauri.macos.conf.json");
const WINDOWS: &str = include_str!("../tauri.windows.conf.json");
const HOOKS: &str = include_str!("../windows/hooks.nsh");

#[test]
fn all_systems_offer_the_same_types() {
    let linux = extensions(&associations(LINUX));
    let windows: BTreeSet<String> = HOOKS
        .lines()
        .filter_map(|line| line.trim().strip_prefix("!insertmacro SMPNOTE_TYPE \""))
        .map(|rest| rest.trim_end_matches('"').to_owned())
        .collect();
    assert!(linux.contains("txt") && linux.contains("md") && linux.len() > 30);
    assert_eq!(linux, extensions(&associations(MACOS)));
    assert_eq!(linux, windows);
}

#[test]
fn existing_programs_stay_the_default() {
    for entry in associations(MACOS) {
        assert_eq!(entry["rank"], "Alternate");
    }
    // The associations of Tauri would make the program the default on Windows.
    // So would this key for types that have no program yet.
    assert!(!HOOKS.contains("OpenWithProgids\""));
    assert!(!WINDOWS.contains("fileAssociations"));
    assert!(!include_str!("../tauri.conf.json").contains("fileAssociations"));
}
