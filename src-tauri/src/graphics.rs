//! Chooses how WebKit draws on Linux.
//!
//! WebKit has a fast way of drawing (DMABUF) that aborts the whole program if the graphics driver
//! does not play along, and a slower one that always works. Whether the fast one works is found out
//! by trying: the first start with a given driver runs as a child process, and if that dies before
//! showing its window, this process carries on with the safe way. The result is remembered until
//! the driver, WebKit or the program changes.
//!
//! NVIDIA is not tried unless the user asks for it: besides crashes it is known for empty and
//! flickering windows, which the program cannot notice.

use std::{
    ffi::OsString,
    fs,
    os::unix::process::{CommandExt, ExitStatusExt},
    path::{Path, PathBuf},
    process::Command,
};

const SWITCH: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
const TRIAL: &str = "SMPNOTE_GRAPHICS_TRIAL";
const NVIDIA: &str = "/proc/driver/nvidia/version";
const STARTING: &str = "starting";
const WORKS: &str = "works";
const FAILS: &str = "fails";
const IDENTIFIER: &str = "io.github.hightemp.smpnote";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Setting {
    Auto,
    Fast,
    Safe,
}

/// How the fast way went with the current system.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Experience {
    Works,
    Fails,
    /// Never tried, or the last start did not get far enough to tell.
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Plan {
    Safe,
    Fast,
    /// Fast, but in a child process whose crash can be survived.
    Trial,
}

fn plan(setting: Setting, nvidia: bool, experience: Experience) -> Plan {
    match (setting, experience) {
        (Setting::Safe, _) => Plan::Safe,
        (Setting::Auto, _) if nvidia => Plan::Safe,
        (_, Experience::Works) => Plan::Fast,
        (Setting::Auto, Experience::Fails) => Plan::Safe,
        (Setting::Auto, Experience::Unknown) | (Setting::Fast, _) => Plan::Trial,
    }
}

fn read_setting(directory: &Path) -> Setting {
    let settings = fs::read(directory.join("settings.json")).unwrap_or_default();
    let settings: serde_json::Value = serde_json::from_slice(&settings).unwrap_or_default();
    match settings["graphics"].as_str() {
        Some("fast") => Setting::Fast,
        Some("safe") => Setting::Safe,
        _ => Setting::Auto,
    }
}

/// The version of the package; that in `Cargo.toml` is not maintained.
fn program_version() -> String {
    let package: serde_json::Value =
        serde_json::from_str(include_str!("../../package.json")).unwrap_or_default();
    package["version"].as_str().unwrap_or_default().to_owned()
}

/// Identifies everything whose change may make the fast way work or fail.
fn describe_system() -> String {
    let read = |path| fs::read_to_string(path).unwrap_or_default();
    let nvidia = read(NVIDIA);
    let parts = [
        &program_version(),
        &tauri::webview_version().unwrap_or_default(),
        read("/proc/sys/kernel/osrelease").trim(),
        nvidia.lines().next().unwrap_or_default(),
    ]
    .map(str::to_owned);
    parts.join(" | ")
}

/// Chooses the way of drawing. Must run first, while there is only one thread. Returns the record
/// to keep when the fast way is used.
pub fn choose() -> Option<Record> {
    let directory = data_directory(|name| std::env::var_os(name))?;
    let record = Record::new(&directory, &describe_system());
    if std::env::var_os(TRIAL).is_some() {
        return Some(record);
    }
    if std::env::var_os(SWITCH).is_some() {
        return None;
    }
    let nvidia = Path::new(NVIDIA).exists();
    match plan(read_setting(&directory), nvidia, record.experience()) {
        Plan::Fast => return Some(record),
        Plan::Trial => run_trial(&record),
        Plan::Safe => {}
    }
    // SAFETY: no other thread exists yet that could read the environment.
    unsafe { std::env::set_var(SWITCH, "1") };
    None
}

/// Runs the program as a child process until it ends. Returns only if it died before showing its
/// window.
fn run_trial(record: &Record) {
    let Ok(program) = std::env::current_exe() else {
        return;
    };
    let mut command = Command::new(program);
    command.args(std::env::args_os().skip(1)).env(TRIAL, "1");
    // SAFETY: `prctl` is safe to call between `fork` and `exec`.
    unsafe {
        command.pre_exec(|| {
            // Whoever ends this process means the program, which is the child.
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
            Ok(())
        });
    }
    let Ok(status) = command.status() else {
        return;
    };
    if status.signal().is_some() && record.interrupted() {
        record.fail();
        return;
    }
    std::process::exit(status.code().unwrap_or(1));
}

/// Remembers how the fast way went. Valid only for one combination of driver and versions.
pub struct Record {
    file: PathBuf,
    system: String,
}

impl Record {
    fn new(directory: &Path, system: &str) -> Self {
        Self {
            file: directory.join("graphics"),
            system: system.to_owned(),
        }
    }

    fn experience(&self) -> Experience {
        match self.read().as_deref() {
            Some(WORKS) => Experience::Works,
            Some(FAILS) => Experience::Fails,
            _ => Experience::Unknown,
        }
    }

    /// The stored state, if it is about the current system.
    fn read(&self) -> Option<String> {
        let content = fs::read_to_string(&self.file).ok()?;
        let (state, system) = content.split_once('\n')?;
        (system == self.system).then(|| state.to_owned())
    }

    fn write(&self, state: &str) {
        // Without a record the program works as well; it only has to try again next time.
        let _ = self.file.parent().map(fs::create_dir_all);
        let _ = fs::write(&self.file, format!("{state}\n{}", self.system));
    }

    /// Notes that a fast start begins. Not for an instance that only passes files on.
    pub fn begin(&self) {
        self.write(STARTING);
    }

    /// Notes that the window is visible.
    pub fn succeed(&self) {
        self.write(WORKS);
    }

    fn fail(&self) {
        self.write(FAILS);
    }

    /// True between `begin` and `succeed`.
    fn interrupted(&self) -> bool {
        self.read().as_deref() == Some(STARTING)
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

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn the_fast_way_is_tried_once_and_then_used_or_avoided() {
        use Experience::*;
        let auto = |experience| plan(Setting::Auto, false, experience);
        assert_eq!(
            [Unknown, Works, Fails].map(auto),
            [Plan::Trial, Plan::Fast, Plan::Safe]
        );
    }

    #[test]
    fn nvidia_is_safe_unless_the_user_wants_it_fast() {
        use Experience::*;
        for experience in [Unknown, Works, Fails] {
            assert_eq!(plan(Setting::Auto, true, experience), Plan::Safe);
        }
        let fast = |experience| plan(Setting::Fast, true, experience);
        // A wish is tried again at every start, but a crash is still survived.
        assert_eq!(
            [Unknown, Works, Fails].map(fast),
            [Plan::Trial, Plan::Fast, Plan::Trial]
        );
    }

    #[test]
    fn safe_means_safe() {
        assert_eq!(plan(Setting::Safe, false, Experience::Works), Plan::Safe);
    }

    #[test]
    fn remembers_the_result_until_the_system_changes() {
        let dir = tempdir().unwrap();
        let old = Record::new(&dir.path().join("new"), "driver 1");
        assert_eq!(old.experience(), Experience::Unknown);
        old.begin();
        assert!(old.interrupted());
        assert_eq!(
            old.experience(),
            Experience::Unknown,
            "a crash later on leads to a new trial"
        );
        old.fail();
        assert!(!old.interrupted());
        assert_eq!(old.experience(), Experience::Fails);

        let new = Record::new(&dir.path().join("new"), "driver 2");
        assert_eq!(new.experience(), Experience::Unknown);
        assert!(!new.interrupted());
        new.begin();
        new.succeed();
        assert_eq!(new.experience(), Experience::Works);
        assert_eq!(old.experience(), Experience::Unknown);
    }

    #[test]
    fn a_new_version_of_the_program_is_a_new_system() {
        let version = program_version();
        assert!(
            version.split('.').count() == 3 && version != "0.0.0",
            "{version}"
        );
        assert!(describe_system().starts_with(&version));
    }

    #[test]
    fn ignores_records_of_older_versions() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("graphics"), "careful").unwrap();
        assert_eq!(
            Record::new(dir.path(), "driver 1").experience(),
            Experience::Unknown
        );
    }

    #[test]
    fn reads_the_wish_of_the_user() {
        let dir = tempdir().unwrap();
        assert_eq!(read_setting(dir.path()), Setting::Auto);
        for (text, setting) in [
            (r#"{"graphics":"fast"}"#, Setting::Fast),
            (r#"{"graphics":"safe"}"#, Setting::Safe),
            (r#"{"graphics":5}"#, Setting::Auto),
            ("{ broken", Setting::Auto),
        ] {
            fs::write(dir.path().join("settings.json"), text).unwrap();
            assert_eq!(read_setting(dir.path()), setting, "{text}");
        }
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
