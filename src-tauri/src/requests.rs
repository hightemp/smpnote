//! Files that the system or another instance asked us to open.

use std::{path::Path, sync::Mutex};

/// Requests waiting for the frontend, which may not be ready yet when they arrive.
#[derive(Default)]
pub struct Requests(Mutex<Vec<String>>);

impl Requests {
    pub fn add(&self, paths: Vec<String>) {
        self.0.lock().unwrap().extend(paths);
    }
}

/// Extracts file paths from command line arguments, program name included.
pub fn paths(arguments: &[String], directory: &Path) -> Vec<String> {
    let mut only_paths = false;
    let mut paths = Vec::new();
    for argument in arguments.iter().skip(1) {
        if only_paths || !argument.starts_with('-') {
            paths.push(directory.join(argument).to_string_lossy().into_owned());
        } else if argument == "--" {
            only_paths = true;
        }
    }
    paths
}

#[tauri::command]
pub fn take_requested_files(requests: tauri::State<'_, Requests>) -> Vec<String> {
    std::mem::take(&mut *requests.0.lock().unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arguments_become_absolute_paths() {
        let directory = std::env::temp_dir();
        let absolute = directory.join("b").to_string_lossy().into_owned();
        let arguments = ["smpnote", "--flag", "a.txt", &absolute, "--", "-dash"].map(String::from);
        let expected = ["a.txt", "b", "-dash"].map(|name| directory.join(name));
        assert_eq!(
            paths(&arguments, &directory),
            expected.map(|p| p.to_string_lossy().into_owned())
        );
        assert!(paths(&[], &directory).is_empty());
    }
}
