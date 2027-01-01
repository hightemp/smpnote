pub mod files;
pub mod geometry;
#[cfg(target_os = "linux")]
pub mod graphics;
pub mod requests;
pub mod search;
pub mod session;
pub mod settings;
pub mod window;

use requests::Requests;
use session::commands::SessionState;
use settings::SettingsFile;
use std::{path::PathBuf, time::Duration};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewWindow, Wry, plugin::TauriPlugin};
use window::WindowPlacement;

#[cfg(target_os = "linux")]
type Graphics = graphics::Record;
#[cfg(not(target_os = "linux"))]
type Graphics = ();

pub fn run() {
    #[cfg(target_os = "linux")]
    let graphics = graphics::choose();
    #[cfg(not(target_os = "linux"))]
    let graphics = None::<()>;

    tauri::Builder::default()
        // Must come first: a second instance only passes its files on and exits.
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, directory| {
                request_files(app, requests::paths(&arguments, directory.as_ref()));
                focus_window(app);
            },
        ))
        .plugin(record_start(graphics))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(Requests::default())
        .manage(search::Searches::default())
        .setup(|app| {
            let directory = data_directory(app.handle())?;
            let settings = SettingsFile::new(&directory);
            if let Some(window) = app.get_webview_window("main") {
                window::set_frame(&window, settings.system_title_bar())?;
                let placement = WindowPlacement::new(&directory);
                placement.restore(&window)?;
                let watched = window.clone();
                window.on_window_event(move |event| placement.handle(&watched, event));
                show_eventually(window);
            }
            app.manage(settings);
            app.manage(SessionState::open(&directory.join("session")));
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
            files::commands::check_files,
            files::commands::read_tail,
            requests::take_requested_files,
            search::cancel_search,
            search::search_files,
            session::commands::load_session,
            session::commands::write_session_tab,
            session::commands::commit_session,
            settings::load_settings,
            settings::save_settings,
            window::set_system_title_bar,
            window::show_window,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start smpnote")
        .run(|app, event| match event {
            // Cmd+Q on macOS quits without closing the window. Close it instead, which lets the
            // frontend save the session first and then ends the program.
            RunEvent::ExitRequested {
                code: None, api, ..
            } => {
                if let Some(window) = app.get_webview_window("main") {
                    api.prevent_exit();
                    let _ = window.close();
                }
            }
            // macOS passes files to open as events instead of arguments.
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                let paths = urls.iter().filter_map(|url| url.to_file_path().ok());
                request_files(
                    app,
                    paths.map(|p| p.to_string_lossy().into_owned()).collect(),
                );
                focus_window(app);
            }
            _ => {}
        });
}

/// Notes that a start begins whose drawing may fail. Comes after the check for other instances and
/// before the first window.
fn record_start(graphics: Option<Graphics>) -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("record-start")
        .setup(move |_app, _| {
            #[cfg(target_os = "linux")]
            if let Some(record) = graphics {
                record.begin();
                _app.manage(record);
            }
            #[cfg(not(target_os = "linux"))]
            let _ = graphics;
            Ok(())
        })
        .build()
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

/// The frontend shows the window when it is ready. Should it fail, a visible broken window is
/// still better than a program that seems not to start.
fn show_eventually(window: WebviewWindow) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(10));
        let _ = window.show();
    });
}

fn focus_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
