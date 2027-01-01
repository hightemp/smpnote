//! The frame of the main window: our own title bar or the one of the system.

use crate::{
    files::atomic,
    geometry::{Placement, Rect, center, fit},
};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent, command};

/// Remembers size and position of the window between launches.
pub struct WindowPlacement {
    file: PathBuf,
    current: Mutex<Option<Placement>>,
}

impl WindowPlacement {
    pub fn new(directory: &Path) -> Self {
        let file = directory.join("window.json");
        let stored = std::fs::read(&file).ok();
        let current = stored.and_then(|bytes| serde_json::from_slice(&bytes).ok());
        Self {
            file,
            current: Mutex::new(current),
        }
    }

    /// Puts the window where it was, or in the middle of the main screen.
    pub fn restore(&self, window: &WebviewWindow) -> tauri::Result<()> {
        let mut monitors = window.available_monitors()?;
        let main = window.primary_monitor()?;
        monitors.sort_by_key(|monitor| {
            main.as_ref()
                .is_none_or(|main| main.position() != monitor.position())
        });
        let areas: Vec<Rect> = monitors
            .iter()
            .map(|monitor| {
                let area = monitor.work_area();
                Rect {
                    x: area.position.x,
                    y: area.position.y,
                    width: area.size.width,
                    height: area.size.height,
                }
            })
            .collect();
        let stored = *self.current.lock().unwrap();
        let rect = match (stored, areas.first()) {
            (Some(Placement { rect, .. }), _) => {
                // The frame belongs to the window too; on Windows a part of it is invisible.
                let (outer, inner) = (window.outer_size()?, window.inner_size()?);
                let frame_width = outer.width.saturating_sub(inner.width);
                let frame_height = outer.height.saturating_sub(inner.height);
                let whole = Rect {
                    width: rect.width + frame_width,
                    height: rect.height + frame_height,
                    ..rect
                };
                let fitted = fit(whole, &areas);
                Rect {
                    width: fitted.width.saturating_sub(frame_width),
                    height: fitted.height.saturating_sub(frame_height),
                    ..fitted
                }
            }
            (None, Some(area)) => {
                let size = window.inner_size()?;
                center(size.width, size.height, *area)
            }
            (None, None) => return Ok(()),
        };
        window.set_size(PhysicalSize::new(rect.width, rect.height))?;
        window.set_position(PhysicalPosition::new(rect.x, rect.y))?;
        if stored.is_some_and(|placement| placement.maximized) {
            window.maximize()?;
        }
        Ok(())
    }

    pub fn handle(&self, window: &WebviewWindow, event: &WindowEvent) {
        match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                let _ = self.note(window);
            }
            // Losing the focus is included because the program may be ended without being closed.
            WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. } => self.store(),
            _ => {}
        }
    }

    fn note(&self, window: &WebviewWindow) -> tauri::Result<()> {
        if window.is_minimized()? || !window.is_visible()? {
            return Ok(());
        }
        let maximized = window.is_maximized()?;
        let (position, size) = (window.outer_position()?, window.inner_size()?);
        let mut current = self.current.lock().unwrap();
        // A maximized window keeps the place to which it will return.
        let rect = current.filter(|_| maximized).map_or(
            Rect {
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
            },
            |placement| placement.rect,
        );
        *current = Some(Placement { rect, maximized });
        Ok(())
    }

    /// The place of the window is not worth bothering anyone when it cannot be stored.
    fn store(&self) {
        if let Some(placement) = *self.current.lock().unwrap() {
            let _ = serde_json::to_vec(&placement).map(|bytes| atomic::write(&self.file, &bytes));
        }
    }
}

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
        .map_err(|error| error.to_string())?;
    #[cfg(target_os = "linux")]
    if let Some(record) = tauri::Manager::try_state::<crate::graphics::Record>(&window) {
        record.succeed();
    }
    Ok(())
}
