//! The frame of the main window: our own title bar or the one of the system.

use tauri::{WebviewWindow, command};

/// Chooses who draws the title bar.
pub fn set_frame(window: &WebviewWindow, system: bool) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        // The system frame always stays: it provides the shadow, rounded corners and resizing.
        // With our own title bar it becomes invisible.
        use tauri::TitleBarStyle;
        window.set_decorations(true)?;
        window.set_title_bar_style(if system {
            TitleBarStyle::Visible
        } else {
            TitleBarStyle::Overlay
        })?;
        hide_system_buttons(window, !system)
    }
    #[cfg(not(target_os = "macos"))]
    window.set_decorations(system)
}

#[cfg(target_os = "macos")]
fn hide_system_buttons(window: &WebviewWindow, hidden: bool) -> tauri::Result<()> {
    use objc2_app_kit::{NSWindow, NSWindowButton};
    let pointer = window.ns_window()?.cast::<NSWindow>();
    // SAFETY: Tauri returns the window it owns, and this runs on the main thread.
    let Some(window) = (unsafe { pointer.as_ref() }) else {
        return Ok(());
    };
    for button in [
        NSWindowButton::CloseButton,
        NSWindowButton::MiniaturizeButton,
        NSWindowButton::ZoomButton,
    ] {
        if let Some(button) = window.standardWindowButton(button) {
            button.setHidden(hidden);
        }
    }
    Ok(())
}

// Synchronous commands run on the main thread, which window functions of macOS require.
#[command]
pub fn set_system_title_bar(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    set_frame(&window, enabled).map_err(|error| error.to_string())
}

/// Shows the window once the interface is ready, so it never flashes white.
#[command]
pub fn show_window(window: WebviewWindow) -> Result<(), String> {
    window
        .show()
        .and_then(|()| window.set_focus())
        .map_err(|error| error.to_string())
}
