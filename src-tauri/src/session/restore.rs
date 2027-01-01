//! Combines the stored session with the current state of the files it refers to.

use super::store::{Store, Tab};
use crate::files::{
    commands::{FileError, FileFormat, OpenedFile, open_file},
    fingerprint::{DiskState, Fingerprint},
};
use serde::Serialize;
use std::{io, path::PathBuf};

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Restored {
    pub active: Option<String>,
    pub tabs: Vec<RestoredTab>,
    /// Files without unsaved changes that can no longer be opened.
    pub lost: Vec<String>,
    /// Something was damaged and had to be reconstructed.
    pub recovered: bool,
    /// The highest revision in use; new content must use higher ones.
    pub revision: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredTab {
    pub id: String,
    pub path: Option<String>,
    pub untitled_number: Option<u32>,
    pub text: String,
    /// The text differs from the file, or has no file yet.
    pub dirty: bool,
    /// What the file contains, when `dirty` and known.
    pub saved_text: Option<String>,
    pub saved_format: Option<FileFormat>,
    /// What happened to the file since the tab last saw it.
    pub disk: DiskState,
    pub format: Option<FileFormat>,
    pub fingerprint: Option<Fingerprint>,
    pub read_only: bool,
    pub mixed_eol: bool,
    pub history: Option<String>,
    pub selection: Option<serde_json::Value>,
    pub top: u64,
    pub view: Option<serde_json::Value>,
}

/// Restores every tab. Fails only when stored texts exist but cannot be read: continuing would
/// let the next commit delete them.
pub fn restore(store: &Store) -> io::Result<Restored> {
    let loaded = store.load()?;
    let mut restored = Restored {
        active: loaded.session.active,
        recovered: loaded.recovered,
        revision: store.last_revision()?,
        ..Restored::default()
    };
    for tab in loaded.session.tabs {
        let path = tab.path.clone();
        match restore_tab(store, tab)? {
            Some(tab) => restored.tabs.push(tab),
            None => restored.lost.extend(path),
        }
    }
    Ok(restored)
}

fn restore_tab(store: &Store, tab: Tab) -> io::Result<Option<RestoredTab>> {
    let backup = match tab
        .backup
        .map(|revision| store.read_text(&tab.id, revision))
    {
        None => None,
        Some(Ok(text)) => Some(text),
        Some(Err(error)) if error.kind() == io::ErrorKind::NotFound => None,
        Some(Err(error)) => return Err(error),
    };
    let file = tab.path.as_ref().map(|path| open_known(path, &tab));
    let Some(content) = combine(backup, file, &tab) else {
        return Ok(None);
    };
    let history = tab
        .history
        .and_then(|rev| store.read_history(&tab.id, rev, &content.text));
    Ok(Some(RestoredTab {
        id: tab.id,
        path: tab.path,
        untitled_number: tab.untitled_number,
        history,
        selection: tab.selection,
        top: tab.top,
        view: tab.view,
        text: content.text,
        dirty: content.dirty,
        saved_text: content.saved_text,
        saved_format: content.saved_format,
        disk: content.disk,
        format: content.format,
        fingerprint: content.fingerprint,
        read_only: content.read_only,
        mixed_eol: content.mixed_eol,
    }))
}

struct Content {
    text: String,
    dirty: bool,
    saved_text: Option<String>,
    saved_format: Option<FileFormat>,
    disk: DiskState,
    format: Option<FileFormat>,
    fingerprint: Option<Fingerprint>,
    read_only: bool,
    mixed_eol: bool,
}

fn combine(
    backup: Option<String>,
    file: Option<Result<OpenedFile, FileError>>,
    tab: &Tab,
) -> Option<Content> {
    let unsaved = |text, saved_text, disk| Content {
        text,
        dirty: true,
        saved_text,
        saved_format: None,
        disk,
        format: tab.format.clone(),
        fingerprint: tab.fingerprint.clone(),
        read_only: false,
        mixed_eol: false,
    };
    match (backup, file) {
        (backup, Some(Ok(file))) => {
            let same = tab
                .fingerprint
                .as_ref()
                .is_some_and(|f| f.same_content(&file.fingerprint));
            // Detection may guess another encoding, so for an unchanged file the session knows best.
            let known = tab
                .saved_format
                .as_ref()
                .or(tab.format.as_ref())
                .filter(|_| same);
            let file_format = known.cloned().unwrap_or(file.format);
            if let Some(text) = backup {
                // Both are equal after a crash right after saving.
                let same_format = tab.format.as_ref().is_none_or(|f| *f == file_format);
                if text != file.text || !same_format {
                    if !same && text != file.text {
                        return Some(unsaved(text, None, DiskState::Changed));
                    }
                    return Some(Content {
                        saved_format: Some(file_format),
                        fingerprint: Some(file.fingerprint),
                        ..unsaved(text, Some(file.text), DiskState::Unchanged)
                    });
                }
            }
            Some(Content {
                text: file.text,
                dirty: false,
                saved_text: None,
                saved_format: None,
                disk: DiskState::Unchanged,
                format: Some(file_format),
                fingerprint: Some(file.fingerprint),
                read_only: file.read_only,
                mixed_eol: file.mixed_eol,
            })
        }
        (Some(text), Some(Err(_))) => Some(unsaved(text, None, DiskState::Missing)),
        (None, Some(Err(_))) => None,
        (backup, None) => {
            let text = backup.unwrap_or_default();
            let dirty = !text.is_empty();
            let content = unsaved(text, Some(String::new()), DiskState::Unchanged);
            Some(Content { dirty, ..content })
        }
    }
}

/// Opens the file of a tab. Detection could guess differently this time, so the known encoding is
/// reused unless another program rewrote the file.
fn open_known(path: &str, tab: &Tab) -> Result<OpenedFile, FileError> {
    let path = PathBuf::from(path);
    let unchanged = tab.fingerprint.as_ref().is_some_and(|known| {
        known
            .compare(&path)
            .is_ok_and(|state| state == DiskState::Unchanged)
    });
    let format = tab.saved_format.as_ref().or(tab.format.as_ref());
    let encoding = format.filter(|_| unchanged).map(|f| f.encoding.clone());
    // The user already agreed to open it, however big it is.
    open_file(path, encoding, Some(true))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        files::text::Eol,
        session::store::{Session, VERSION},
    };
    use std::fs;
    use tempfile::{TempDir, tempdir};

    struct Fixture {
        store: Store,
        file: PathBuf,
        tab: Tab,
        _dir: TempDir,
    }

    /// A tab for a file with the content "disk".
    fn fixture() -> Fixture {
        let dir = tempdir().unwrap();
        let store = Store::open(&dir.path().join("session")).unwrap();
        let file = dir.path().join("a.txt");
        fs::write(&file, "disk").unwrap();
        let opened = open_file(file.clone(), None, None).unwrap();
        let tab = Tab {
            id: "a".into(),
            path: Some(file.to_string_lossy().into_owned()),
            format: Some(opened.format),
            fingerprint: Some(opened.fingerprint),
            ..Tab::default()
        };
        Fixture {
            store,
            file,
            tab,
            _dir: dir,
        }
    }

    impl Fixture {
        fn with_backup(mut self, text: &str) -> Self {
            self.store
                .write_tab("a", 7, text, true, Some("[1]"))
                .unwrap();
            (self.tab.backup, self.tab.history) = (Some(7), Some(7));
            self
        }

        fn restore(&self) -> Restored {
            let tabs = vec![self.tab.clone()];
            self.store
                .commit(&Session {
                    version: VERSION,
                    active: None,
                    tabs,
                })
                .unwrap();
            restore(&self.store).unwrap()
        }

        fn restore_tab(&self) -> RestoredTab {
            self.restore().tabs.pop().unwrap()
        }
    }

    #[test]
    fn clean_tab_shows_the_file() {
        let tab = fixture().restore_tab();
        assert_eq!(
            (tab.text.as_str(), tab.dirty, tab.disk),
            ("disk", false, DiskState::Unchanged)
        );
    }

    #[test]
    fn clean_tab_follows_outside_changes() {
        let fixture = fixture();
        fs::write(&fixture.file, "new disk").unwrap();
        let tab = fixture.restore_tab();
        assert_eq!((tab.text.as_str(), tab.dirty), ("new disk", false));
        assert_ne!(tab.fingerprint, fixture.tab.fingerprint);
    }

    #[test]
    fn clean_tab_without_a_file_is_reported() {
        let fixture = fixture();
        fs::remove_file(&fixture.file).unwrap();
        let restored = fixture.restore();
        assert!(restored.tabs.is_empty());
        assert_eq!(restored.lost, [fixture.tab.path.unwrap()]);
    }

    #[test]
    fn unsaved_text_returns_and_the_file_is_untouched() {
        let fixture = fixture().with_backup("mine");
        let tab = fixture.restore_tab();
        assert_eq!(
            (tab.text.as_str(), tab.dirty, tab.disk),
            ("mine", true, DiskState::Unchanged)
        );
        assert_eq!(tab.saved_text.as_deref(), Some("disk"));
        assert_eq!(tab.history.as_deref(), Some("[1]"));
        assert_eq!(fixture.restore().revision, 7);
        assert_eq!(fs::read(&fixture.file).unwrap(), b"disk");
    }

    #[test]
    fn outside_changes_conflict_with_unsaved_text() {
        let fixture = fixture().with_backup("mine");
        fs::write(&fixture.file, "theirs").unwrap();
        let tab = fixture.restore_tab();
        assert_eq!(
            (tab.text.as_str(), tab.dirty, tab.disk),
            ("mine", true, DiskState::Changed)
        );
        assert_eq!(tab.saved_text, None);
        assert_eq!(
            tab.fingerprint, fixture.tab.fingerprint,
            "saving must still detect the conflict"
        );
    }

    #[test]
    fn unsaved_text_survives_the_loss_of_the_file() {
        let fixture = fixture().with_backup("mine");
        fs::remove_file(&fixture.file).unwrap();
        let tab = fixture.restore_tab();
        assert_eq!(
            (tab.text.as_str(), tab.dirty, tab.disk),
            ("mine", true, DiskState::Missing)
        );
    }

    #[test]
    fn crash_right_after_saving_leaves_a_clean_tab() {
        let fixture = fixture().with_backup("mine");
        fs::write(&fixture.file, "mine").unwrap();
        let tab = fixture.restore_tab();
        assert_eq!((tab.dirty, tab.disk), (false, DiskState::Unchanged));
        assert_ne!(tab.fingerprint, fixture.tab.fingerprint);
    }

    #[test]
    fn a_changed_format_is_an_unsaved_change() {
        let mut fixture = fixture().with_backup("да");
        let known = |eol| FileFormat {
            encoding: "windows-1251".into(),
            bom: false,
            eol,
        };
        fs::write(&fixture.file, b"\xe4\xe0").unwrap();
        let opened = open_file(fixture.file.clone(), Some("windows-1251".into()), None).unwrap();
        fixture.tab.fingerprint = Some(opened.fingerprint);
        fixture.tab.saved_format = Some(known(opened.format.eol));
        let utf8 = FileFormat {
            encoding: "UTF-8".into(),
            ..known(opened.format.eol)
        };
        fixture.tab.format = Some(utf8.clone());

        let tab = fixture.restore_tab();
        assert_eq!((tab.text.as_str(), tab.dirty), ("да", true));
        assert_eq!(
            tab.saved_text.as_deref(),
            Some("да"),
            "read in the old encoding"
        );
        assert_eq!(
            (tab.format, tab.saved_format),
            (Some(utf8), fixture.tab.saved_format.clone())
        );
    }

    #[test]
    fn untitled_text_is_unsaved() {
        let mut fixture = fixture().with_backup("draft");
        (fixture.tab.path, fixture.tab.fingerprint) = (None, None);
        fixture.tab.untitled_number = Some(3);
        let tab = fixture.restore_tab();
        assert_eq!(
            (tab.text.as_str(), tab.dirty, tab.untitled_number),
            ("draft", true, Some(3))
        );
        assert_eq!(tab.saved_text.as_deref(), Some(""));
    }

    #[test]
    fn the_known_encoding_is_reused() {
        let mut fixture = fixture();
        // Too short to be detected reliably.
        fs::write(&fixture.file, b"\xe4\xe0").unwrap();
        let opened = open_file(fixture.file.clone(), Some("windows-1251".into()), None).unwrap();
        fixture.tab.format = Some(opened.format);
        fixture.tab.fingerprint = Some(opened.fingerprint);
        let tab = fixture.restore_tab();
        assert_eq!(tab.text, "да");
        let format = FileFormat {
            encoding: "windows-1251".into(),
            bom: false,
            eol: Eol::Lf,
        };
        assert_eq!(tab.format.unwrap().encoding, format.encoding);
    }
}
