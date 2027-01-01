pub mod files;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            files::commands::open_file,
            files::commands::save_file,
            files::commands::check_file,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start smpnote");
}
