//! User preferences. The frontend owns their meaning; only what affects the window is read here.

use crate::files::atomic;
use serde_json::{Map, Value};
use std::{
    io,
    path::{Path, PathBuf},
};

pub struct SettingsFile(PathBuf);

impl SettingsFile {
    pub fn new(directory: &Path) -> Self {
        Self(directory.join("settings.json"))
    }

    /// Returns an empty object when there are no usable settings.
    pub fn load(&self) -> Map<String, Value> {
        let Ok(bytes) = std::fs::read(&self.0) else {
            return Map::new();
        };
        serde_json::from_slice(&bytes).unwrap_or_else(|_| {
            let _ = std::fs::copy(&self.0, self.0.with_extension("corrupt.json"));
            Map::new()
        })
    }

    pub fn save(&self, settings: &Map<String, Value>) -> io::Result<()> {
        if let Some(directory) = self.0.parent() {
            std::fs::create_dir_all(directory)?;
        }
        atomic::write(&self.0, &serde_json::to_vec_pretty(settings)?)
    }

    pub fn system_title_bar(&self) -> bool {
        self.load().get("systemTitleBar") == Some(&Value::Bool(true))
    }
}

#[tauri::command]
pub fn load_settings(file: tauri::State<'_, SettingsFile>) -> Map<String, Value> {
    file.load()
}

#[tauri::command]
pub fn save_settings(
    file: tauri::State<'_, SettingsFile>,
    settings: Map<String, Value>,
) -> Result<(), String> {
    file.save(&settings).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn round_trips_unknown_values_and_creates_the_directory() {
        let dir = tempdir().unwrap();
        let file = SettingsFile::new(&dir.path().join("new"));
        assert!(file.load().is_empty() && !file.system_title_bar());
        let mut settings = Map::new();
        settings.insert("systemTitleBar".into(), true.into());
        settings.insert("future".into(), 5.into());
        file.save(&settings).unwrap();
        assert_eq!(file.load(), settings);
        assert!(file.system_title_bar());
    }

    #[test]
    fn damaged_settings_are_set_aside() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("settings.json"), "{ broken").unwrap();
        assert!(SettingsFile::new(dir.path()).load().is_empty());
        let kept = fs::read_to_string(dir.path().join("settings.corrupt.json")).unwrap();
        assert_eq!(kept, "{ broken");
    }
}
