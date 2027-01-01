//! Guards the webview hardening described in the PRD, section 7.

use serde_json::Value;

fn security() -> Value {
    let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    config["app"]["security"].clone()
}

#[test]
fn production_csp_allows_only_local_content() {
    let security = security();
    let csp = security["csp"].as_str().expect("CSP must be set");
    assert!(csp.contains("default-src 'self'"), "{csp}");
    assert!(!csp.contains("unsafe-eval"), "{csp}");
    for source in csp.split([' ', ';']).filter(|s| s.contains("://")) {
        assert_eq!(source, "http://ipc.localhost", "remote source in CSP");
    }
}

#[test]
fn inline_scripts_are_forbidden() {
    let security = security();
    let csp = security["csp"].as_str().unwrap();
    let scripts = csp.split(';').find(|d| d.trim().starts_with("script-src"));
    assert!(
        !scripts.unwrap_or_default().contains("unsafe-inline"),
        "{csp}"
    );
}
