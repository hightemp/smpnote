//! On-disk session format.
//!
//! ```text
//! session.json          tabs, order, cursors
//! session.prev.json     the previous valid manifest
//! backups/<id>.<rev>.txt   text of a changed tab, UTF-8
//! history/<id>.<rev>.json  undo history, bound to the text by its hash
//! ```
//!
//! Content is written first under a new revision, then the manifest that refers to it, and only
//! then are old revisions deleted. A crash at any point leaves a complete version.

use crate::files::{atomic, commands::FileFormat, fingerprint::Fingerprint};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    fs::{self, File},
    io,
    path::{Path, PathBuf},
};

pub const VERSION: u32 = 1;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Session {
    pub version: u32,
    pub active: Option<String>,
    pub tabs: Vec<Tab>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Tab {
    pub id: String,
    pub path: Option<String>,
    pub untitled_number: Option<u32>,
    /// Revision of the unsaved text; none when the tab matches its file.
    pub backup: Option<u64>,
    /// Revision of the undo history.
    pub history: Option<u64>,
    pub format: Option<FileFormat>,
    /// Format of the file itself, which differs after the user picked another one.
    pub saved_format: Option<FileFormat>,
    /// The file as it was last read or written.
    pub fingerprint: Option<Fingerprint>,
    /// Serialized editor selection, opaque here.
    pub selection: Option<serde_json::Value>,
    /// Offset of the first visible line.
    pub top: u64,
    /// Properties that only the frontend understands.
    pub view: Option<serde_json::Value>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Loaded {
    pub session: Session,
    /// The newest manifest was unusable, or texts were found that it does not mention.
    pub recovered: bool,
}

pub struct Store {
    directory: PathBuf,
    /// Held for the lifetime of the store: two processes would delete each other's texts.
    _lock: File,
}

#[derive(Clone, Copy)]
enum Kind {
    Backup,
    History,
}

impl Kind {
    fn parts(self) -> (&'static str, &'static str) {
        match self {
            Self::Backup => ("backups", "txt"),
            Self::History => ("history", "json"),
        }
    }
}

#[derive(Serialize, Deserialize)]
struct HistoryFile {
    text_hash: String,
    history: String,
}

type Revisions = BTreeMap<String, u64>;

impl Store {
    /// Opens the store, failing if another process uses it.
    pub fn open(directory: &Path) -> io::Result<Self> {
        if let Some(parent) = directory.parent() {
            fs::create_dir_all(parent)?;
        }
        let lock = File::create(directory.with_extension("lock"))?;
        lock.try_lock().map_err(io::Error::from)?;
        set_aside_newer_format(directory)?;
        create_private_directory(directory)?;
        for kind in [Kind::Backup, Kind::History] {
            fs::create_dir_all(directory.join(kind.parts().0))?;
        }
        Ok(Self {
            directory: directory.into(),
            _lock: lock,
        })
    }

    /// Writes the content of one tab. It takes effect with the next `commit`.
    pub fn write_tab(
        &self,
        id: &str,
        revision: u64,
        text: &str,
        keep_text: bool,
        history: Option<&str>,
    ) -> io::Result<()> {
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "invalid tab id",
            ));
        }
        if let Some(history) = history {
            let file = HistoryFile {
                text_hash: hash(text),
                history: history.to_owned(),
            };
            atomic::write(
                &self.content(Kind::History, id, revision),
                &serde_json::to_vec(&file)?,
            )?;
        }
        if keep_text {
            atomic::write(&self.content(Kind::Backup, id, revision), text.as_bytes())?;
        }
        Ok(())
    }

    /// Makes `session` the current one and deletes content that is no longer needed.
    pub fn commit(&self, session: &Session) -> io::Result<()> {
        let (current, previous) = (self.manifest(), self.previous_manifest());
        if let Ok(bytes) = fs::read(&current) {
            // Never let a damaged manifest replace the last good one.
            let keep = if parse(&bytes).is_some() {
                previous.clone()
            } else {
                self.directory.join("session.corrupt.json")
            };
            atomic::write(&keep, &bytes)?;
        }
        atomic::write(&current, &serde_json::to_vec_pretty(session)?)?;
        let previous = read_manifest(&previous).unwrap_or_default();
        self.delete_unused(&[session, &previous]);
        Ok(())
    }

    pub fn load(&self) -> io::Result<Loaded> {
        let current = read_manifest(&self.manifest());
        let previous = read_manifest(&self.previous_manifest());
        let mut recovered = current.is_none() && (self.manifest().exists() || previous.is_some());

        let mut known = Revisions::new();
        for tab in current
            .iter()
            .chain(&previous)
            .flat_map(|session| &session.tabs)
        {
            let revision = known.entry(tab.id.clone()).or_default();
            *revision = (*revision)
                .max(tab.backup.unwrap_or(0))
                .max(tab.history.unwrap_or(0));
        }
        let mut session = current.or(previous).unwrap_or_default();

        // Texts newer than the manifest were written just before a crash.
        for (id, revision) in self.newest(Kind::Backup)? {
            let history = self
                .content(Kind::History, &id, revision)
                .exists()
                .then_some(revision);
            match (
                session.tabs.iter_mut().find(|tab| tab.id == id),
                known.get(&id),
            ) {
                (Some(tab), Some(known)) if revision > *known => {
                    (tab.backup, tab.history) = (Some(revision), history);
                }
                (None, None) => {
                    recovered = true;
                    session.version = VERSION;
                    let backup = Some(revision);
                    session.tabs.push(Tab {
                        id,
                        backup,
                        history,
                        ..Tab::default()
                    });
                }
                // Either up to date, or a tab that was closed or saved on purpose.
                _ => {}
            }
        }
        Ok(Loaded { session, recovered })
    }

    /// The highest revision in use. New content must use higher ones to be recognized as newer.
    pub fn last_revision(&self) -> io::Result<u64> {
        let mut last = 0;
        for kind in [Kind::Backup, Kind::History] {
            last = self.newest(kind)?.into_values().fold(last, u64::max);
        }
        Ok(last)
    }

    pub fn read_text(&self, id: &str, revision: u64) -> io::Result<String> {
        let bytes = fs::read(self.content(Kind::Backup, id, revision))?;
        // After disk damage most of the text is still better than nothing.
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// Returns the undo history only if it belongs to exactly this text.
    pub fn read_history(&self, id: &str, revision: u64, text: &str) -> Option<String> {
        let bytes = fs::read(self.content(Kind::History, id, revision)).ok()?;
        let file: HistoryFile = serde_json::from_slice(&bytes).ok()?;
        (file.text_hash == hash(text)).then_some(file.history)
    }

    fn manifest(&self) -> PathBuf {
        self.directory.join("session.json")
    }

    fn previous_manifest(&self) -> PathBuf {
        self.directory.join("session.prev.json")
    }

    fn content(&self, kind: Kind, id: &str, revision: u64) -> PathBuf {
        let (directory, extension) = kind.parts();
        self.directory
            .join(directory)
            .join(format!("{id}.{revision}.{extension}"))
    }

    fn newest(&self, kind: Kind) -> io::Result<Revisions> {
        let mut newest = Revisions::new();
        for entry in fs::read_dir(self.directory.join(kind.parts().0))? {
            if let Some((id, revision)) = parse_name(&entry?.path()) {
                let known = newest.entry(id).or_default();
                *known = (*known).max(revision);
            }
        }
        Ok(newest)
    }

    /// Leftovers are harmless and retried on the next commit, so errors are ignored.
    fn delete_unused(&self, sessions: &[&Session]) {
        let tabs = || sessions.iter().flat_map(|session| &session.tabs);
        for kind in [Kind::Backup, Kind::History] {
            let used: HashSet<PathBuf> = tabs()
                .filter_map(|tab| {
                    let revision = match kind {
                        Kind::Backup => tab.backup,
                        Kind::History => tab.history,
                    };
                    Some(self.content(kind, &tab.id, revision?))
                })
                .collect();
            let Ok(entries) = fs::read_dir(self.directory.join(kind.parts().0)) else {
                continue;
            };
            for path in entries.flatten().map(|entry| entry.path()) {
                if !used.contains(&path) {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
}

fn hash(text: &str) -> String {
    blake3::hash(text.as_bytes()).to_hex().to_string()
}

fn parse(bytes: &[u8]) -> Option<Session> {
    serde_json::from_slice(bytes)
        .ok()
        .filter(|session: &Session| session.version == VERSION)
}

fn read_manifest(path: &Path) -> Option<Session> {
    parse(&fs::read(path).ok()?)
}

/// Splits `<id>.<revision>.<extension>`; temporary files do not match.
fn parse_name(path: &Path) -> Option<(String, u64)> {
    let (id, revision) = path.file_stem()?.to_str()?.split_once('.')?;
    (!id.is_empty()).then_some((id.to_owned(), revision.parse().ok()?))
}

/// A session written by a newer version of the program is kept for it, not overwritten.
fn set_aside_newer_format(directory: &Path) -> io::Result<()> {
    let Ok(bytes) = fs::read(directory.join("session.json")) else {
        return Ok(());
    };
    let version = serde_json::from_slice::<serde_json::Value>(&bytes)
        .ok()
        .and_then(|manifest| manifest["version"].as_u64())
        .filter(|version| *version > u64::from(VERSION));
    let Some(version) = version else {
        return Ok(());
    };
    let name = directory
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let mut target = directory.with_file_name(format!("{name}-v{version}"));
    for attempt in 2.. {
        if !target.exists() {
            break;
        }
        target = directory.with_file_name(format!("{name}-v{version}-{attempt}"));
    }
    fs::rename(directory, target)
}

/// Unsaved texts may contain secrets, so other users must not read them.
fn create_private_directory(directory: &Path) -> io::Result<()> {
    fs::create_dir_all(directory)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(directory, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::{TempDir, tempdir};

    fn store() -> (TempDir, Store) {
        let dir = tempdir().unwrap();
        let store = Store::open(&dir.path().join("session")).unwrap();
        (dir, store)
    }

    fn tab(id: &str, backup: u64) -> Tab {
        Tab {
            id: id.into(),
            backup: Some(backup),
            ..Tab::default()
        }
    }

    fn session(tabs: Vec<Tab>) -> Session {
        Session {
            version: VERSION,
            active: None,
            tabs,
        }
    }

    /// Writes the texts and commits a session that refers to them.
    fn save(store: &Store, tabs: &[(&str, u64, &str)]) {
        for (id, revision, text) in tabs {
            store.write_tab(id, *revision, text, true, None).unwrap();
        }
        store
            .commit(&session(
                tabs.iter().map(|(id, rev, _)| tab(id, *rev)).collect(),
            ))
            .unwrap();
    }

    fn texts(store: &Store) -> Vec<(String, String)> {
        let tabs = store.load().unwrap().session.tabs;
        tabs.into_iter()
            .map(|t| {
                (
                    t.id.clone(),
                    store.read_text(&t.id, t.backup.unwrap()).unwrap(),
                )
            })
            .collect()
    }

    fn owned(tabs: &[(&str, &str)]) -> Vec<(String, String)> {
        tabs.iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect()
    }

    #[test]
    fn a_new_store_is_empty() {
        assert_eq!(store().1.load().unwrap(), Loaded::default());
    }

    #[test]
    fn restores_order_and_metadata() {
        let (_dir, store) = store();
        let mut tabs = vec![tab("b", 1), tab("a", 1)];
        tabs[0].path = Some("/b.txt".into());
        tabs[1].untitled_number = Some(3);
        tabs[1].top = 42;
        let mut saved = session(tabs);
        saved.active = Some("a".into());
        for id in ["a", "b"] {
            store.write_tab(id, 1, "текст", true, None).unwrap();
        }
        store.commit(&saved).unwrap();
        assert_eq!(
            store.load().unwrap(),
            Loaded {
                session: saved,
                recovered: false
            }
        );
    }

    #[test]
    fn crash_before_the_manifest_keeps_the_newest_text() {
        let (_dir, store) = store();
        save(&store, &[("a", 1, "one")]);
        store.write_tab("a", 2, "two", true, None).unwrap();
        assert_eq!(texts(&store), owned(&[("a", "two")]));
    }

    #[test]
    fn crash_before_the_first_manifest_recovers_new_tabs() {
        let (_dir, store) = store();
        store.write_tab("a", 1, "draft", true, None).unwrap();
        assert_eq!(texts(&store), owned(&[("a", "draft")]));
        assert!(store.load().unwrap().recovered);
    }

    #[test]
    fn corrupt_manifest_falls_back_to_the_previous_one() {
        let (dir, store) = store();
        save(&store, &[("a", 1, "one")]);
        save(&store, &[("a", 2, "two")]);
        fs::write(dir.path().join("session/session.json"), "{ broken").unwrap();
        assert_eq!(
            texts(&store),
            owned(&[("a", "two")]),
            "newest text, even from the lost one"
        );
        assert!(store.load().unwrap().recovered);
    }

    #[test]
    fn texts_survive_the_loss_of_both_manifests() {
        let (dir, store) = store();
        save(&store, &[("a", 1, "one"), ("b", 1, "two")]);
        for name in ["session.json", "session.prev.json"] {
            let _ = fs::write(dir.path().join("session").join(name), "");
        }
        assert_eq!(texts(&store), owned(&[("a", "one"), ("b", "two")]));
    }

    #[test]
    fn closed_tabs_do_not_come_back() {
        let (_dir, store) = store();
        save(&store, &[("a", 1, "one"), ("b", 1, "two")]);
        save(&store, &[("a", 1, "one")]);
        assert_eq!(texts(&store), owned(&[("a", "one")]));
        save(&store, &[("a", 1, "one")]);
        assert_eq!(texts(&store), owned(&[("a", "one")]));
    }

    #[test]
    fn saved_tabs_do_not_become_unsaved_again() {
        let (_dir, store) = store();
        save(&store, &[("a", 1, "one")]);
        let clean = Tab {
            id: "a".into(),
            path: Some("/a".into()),
            ..Tab::default()
        };
        store.commit(&session(vec![clean.clone()])).unwrap();
        let loaded = store.load().unwrap();
        assert_eq!(
            loaded,
            Loaded {
                session: session(vec![clean]),
                recovered: false
            }
        );
    }

    #[test]
    fn old_revisions_are_deleted() {
        let (dir, store) = store();
        for revision in 1..=5 {
            store
                .write_tab("a", revision, "x", true, Some("{}"))
                .unwrap();
            let mut tab = tab("a", revision);
            tab.history = Some(revision);
            store.commit(&session(vec![tab])).unwrap();
        }
        for directory in ["backups", "history"] {
            let count = fs::read_dir(dir.path().join("session").join(directory))
                .unwrap()
                .count();
            assert_eq!(count, 2, "current and previous revision in {directory}");
        }
    }

    #[test]
    fn history_is_bound_to_its_text() {
        let (dir, store) = store();
        store
            .write_tab("a", 1, "text", false, Some(r#"{"done":[]}"#))
            .unwrap();
        assert_eq!(
            store.read_history("a", 1, "text").unwrap(),
            r#"{"done":[]}"#
        );
        assert_eq!(store.read_history("a", 1, "other"), None);
        assert!(
            store.load().unwrap().session.tabs.is_empty(),
            "history alone is not a tab"
        );
        fs::write(dir.path().join("session/history/a.1.json"), "junk").unwrap();
        assert_eq!(store.read_history("a", 1, "text"), None);
    }

    #[test]
    fn newer_format_is_set_aside_untouched() {
        let (dir, store) = store();
        save(&store, &[("a", 1, "one")]);
        let manifest = dir.path().join("session/session.json");
        fs::write(&manifest, r#"{"version":99,"future":true}"#).unwrap();
        drop(store);
        let store = Store::open(&dir.path().join("session")).unwrap();
        assert_eq!(store.load().unwrap(), Loaded::default());
        let kept = dir.path().join("session-v99");
        assert!(kept.join("session.json").exists());
        assert!(kept.join("backups/a.1.txt").exists());
    }

    #[test]
    fn rejects_ids_that_are_not_plain_names() {
        let (_dir, store) = store();
        for id in ["", "../x", "a/b", "a.b"] {
            assert!(store.write_tab(id, 1, "x", true, None).is_err(), "{id:?}");
        }
    }

    #[test]
    fn a_second_process_cannot_use_the_same_session() {
        let (dir, _store) = store();
        assert!(Store::open(&dir.path().join("session")).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_enter() {
        use std::os::unix::fs::PermissionsExt;
        let (dir, _store) = store();
        let mode = fs::metadata(dir.path().join("session"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o700);
    }
}
