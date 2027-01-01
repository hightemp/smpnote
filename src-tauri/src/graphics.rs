//! Keeps the program usable when WebKit cannot talk to the graphics driver.
//!
//! On Linux, WebKit aborts the whole program if its fast way of drawing (DMABUF) fails to start,
//! which is common with the NVIDIA driver. It can be told to use a slower way that always works.
//! For NVIDIA that is done at once. Elsewhere, a start that never got as far as showing the window
//! makes all later starts use the slower way.

use std::{
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
};

const VARIABLE: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
const IDENTIFIER: &str = "io.github.hightemp.smpnote";

const STARTING: &str = "starting";
const CAREFUL: &str = "careful";

/// Remembers in a file how the last start went.
pub struct StartRecord(PathBuf);

impl StartRecord {
    pub fn new(directory: &Path) -> Self {
        Self(directory.join("graphics"))
    }

    /// Tells whether an earlier start failed.
    pub fn failed_before(&self) -> bool {
        self.0.exists()
    }

    /// Notes that a start begins. Not to be called by an instance that only passes files on.
    pub fn begin(&self) {
        let state = if self.failed_before() {
            CAREFUL
        } else {
            STARTING
        };
        // Without this record the program works as well, only without learning from a failure.
        let _ = self.0.parent().map(fs::create_dir_all);
        let _ = fs::write(&self.0, state);
    }

    /// Notes that the window is visible.
    pub fn succeed(&self) {
        if fs::read_to_string(&self.0).is_ok_and(|state| state == STARTING) {
            let _ = fs::remove_file(&self.0);
        }
    }
}

/// Where the program keeps its data, known before the program is set up.
fn data_directory(variable: impl Fn(&str) -> Option<OsString>) -> Option<PathBuf> {
    let set = |name| {
        variable(name)
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
    };
    set("SMPNOTE_DATA_DIR").or_else(|| {
        let data = set("XDG_DATA_HOME").or_else(|| Some(set("HOME")?.join(".local/share")))?;
        Some(data.join(IDENTIFIER))
    })
}

/// Chooses the way of drawing. Must run first, while there is only one thread.
pub fn choose() {
    if std::env::var_os(VARIABLE).is_some() {
        return;
    }
    let nvidia = Path::new("/proc/driver/nvidia/version").exists();
    let failed = || {
        data_directory(|name| std::env::var_os(name))
            .is_some_and(|directory| StartRecord::new(&directory).failed_before())
    };
    if nvidia || failed() {
        // SAFETY: no other thread exists yet that could read the environment.
        unsafe { std::env::set_var(VARIABLE, "1") };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn normal_starts_leave_no_trace() {
        let dir = tempdir().unwrap();
        let record = StartRecord::new(dir.path());
        for _ in 0..3 {
            assert!(!record.failed_before());
            record.begin();
            record.succeed();
        }
    }

    #[test]
    fn after_a_failed_start_all_later_ones_are_careful() {
        let dir = tempdir().unwrap();
        StartRecord::new(dir.path()).begin();
        for _ in 0..3 {
            let record = StartRecord::new(dir.path());
            assert!(record.failed_before());
            record.begin();
            record.succeed();
        }
    }

    #[test]
    fn a_missing_directory_is_created() {
        let dir = tempdir().unwrap();
        let record = StartRecord::new(&dir.path().join("new/deep"));
        assert!(!record.failed_before());
        record.begin();
        assert!(record.failed_before());
    }

    #[test]
    fn finds_the_same_directory_as_tauri() {
        let find = |set: &[(&str, &str)]| {
            data_directory(|name| {
                set.iter()
                    .find(|(key, _)| *key == name)
                    .map(|(_, value)| value.into())
            })
        };
        let home = Some(format!("/home/me/.local/share/{IDENTIFIER}").into());
        assert_eq!(find(&[("HOME", "/home/me")]), home);
        assert_eq!(find(&[("HOME", "/home/me"), ("XDG_DATA_HOME", "")]), home);
        let xdg = Some(format!("/data/{IDENTIFIER}").into());
        assert_eq!(
            find(&[("HOME", "/home/me"), ("XDG_DATA_HOME", "/data")]),
            xdg
        );
        assert_eq!(
            find(&[("SMPNOTE_DATA_DIR", "/own"), ("HOME", "/home/me")]),
            Some("/own".into())
        );
        assert_eq!(find(&[]), None);
        assert!(include_str!("../tauri.conf.json").contains(&format!("\"{IDENTIFIER}\"")));
    }
}
