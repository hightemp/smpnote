pub mod files;
pub mod requests;
pub mod session;
pub mod settings;

use requests::Requests;
use session::commands::SessionState;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, RunEvent};

pub fn run() {
    tauri::Builder::default()
        // Must come first: a second instance only passes its files on and exits.
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, directory| {
                request_files(app, requests::paths(&arguments, directory.as_ref()));
                focus_window(app);
            },
        ))
        .plugin(tauri_plugin_dialog::init())
        .manage(Requests::default())
        .setup(|app| {
            app.manage(SessionState::open(
                &data_directory(app.handle())?.join("session"),
            ));
            let arguments: Vec<String> = std::env::args_os()
                .map(|a| a.to_string_lossy().into_owned())
                .collect();
            let directory = std::env::current_dir().unwrap_or_default();
            app.state::<Requests>()
                .add(requests::paths(&arguments, &directory));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::commands::open_file,
            files::commands::save_file,
            files::commands::check_file,
            requests::take_requested_files,
            session::commands::load_session,
            session::commands::write_session_tab,
            session::commands::commit_session,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start smpnote")
        .run(|app, event| {
            // Cmd+Q on macOS quits without closing the window. Close it instead, which lets the
            // frontend save the session first and then ends the program.
            if let RunEvent::ExitRequested {
                code: None, api, ..
            } = event
                && let Some(window) = app.get_webview_window("main")
            {
                api.prevent_exit();
                let _ = window.close();
            }
        });
}

/// `SMPNOTE_DATA_DIR` allows portable use and isolated tests.
fn data_directory(app: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os("SMPNOTE_DATA_DIR") {
        Some(directory) if !directory.is_empty() => Ok(directory.into()),
        _ => app.path().app_local_data_dir(),
    }
}

fn request_files(app: &AppHandle, paths: Vec<String>) {
    if !paths.is_empty() {
        app.state::<Requests>().add(paths);
        let _ = app.emit("files-requested", ());
    }
}

fn focus_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
