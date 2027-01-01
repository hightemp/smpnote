fn main() {
    // `generate_context!` needs the directory even when the frontend is not built (clippy, tests).
    std::fs::create_dir_all("../dist").expect("create frontend dist directory");
    tauri_build::build();
}
