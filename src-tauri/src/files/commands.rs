//! Commands through which the webview reads and writes user files.

use super::{
    atomic,
    fingerprint::{self, DiskState, Fingerprint},
    tail,
    text::{self, Eol, Format, Unmappable},
};
use encoding_rs::Encoding;
use serde::{Deserialize, Serialize};
use std::{
    io,
    path::{Path, PathBuf},
};

/// The editor needs about 15 times as much memory as the file is big.
const LARGE_FILE: u64 = 100_000_000;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileFormat {
    /// WHATWG encoding name, for example `windows-1251`.
    pub encoding: String,
    pub bom: bool,
    pub eol: Eol,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedFile {
    pub text: String,
    pub format: FileFormat,
    pub mixed_eol: bool,
    pub read_only: bool,
    pub fingerprint: Fingerprint,
}

/// Serialized as `{ kind, ... }`; the frontend turns `kind` into a localized message.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FileError {
    NotFound,
    PermissionDenied,
    IsDirectory,
    /// The file changed since the given fingerprint was taken; nothing was written.
    ChangedOnDisk,
    UnknownEncoding,
    /// Opening needs a lot of memory and has to be allowed explicitly.
    TooLarge {
        size: u64,
    },
    Unmappable {
        character: char,
        line: usize,
    },
    Io {
        message: String,
    },
}

#[tauri::command(async)]
pub fn open_file(
    path: PathBuf,
    encoding: Option<String>,
    allow_large: Option<bool>,
) -> Result<OpenedFile, FileError> {
    if allow_large != Some(true)
        && let Ok(metadata) = std::fs::metadata(&path)
        && metadata.len() > LARGE_FILE
    {
        return Err(FileError::TooLarge {
            size: metadata.len(),
        });
    }
    let forced = encoding.as_deref().map(find_encoding).transpose()?;
    let (bytes, fingerprint) = fingerprint::read(&path).map_err(|e| describe(e, &path))?;
    let decoded = text::decode(&bytes, forced);
    Ok(OpenedFile {
        text: decoded.text,
        format: FileFormat {
            encoding: decoded.format.encoding.name().to_owned(),
            bom: decoded.format.bom,
            eol: decoded.format.eol,
        },
        mixed_eol: decoded.mixed_eol,
        read_only: decoded.read_only,
        fingerprint,
    })
}

/// Saves `text`. With `expected`, refuses to overwrite changes made by another program.
#[tauri::command(async)]
pub fn save_file(
    path: PathBuf,
    text: String,
    format: FileFormat,
    expected: Option<Fingerprint>,
) -> Result<Fingerprint, FileError> {
    let encoding = find_encoding(&format.encoding)?;
    let bytes = text::encode(
        &text,
        Format {
            encoding,
            bom: format.bom,
            eol: format.eol,
        },
    )?;
    if let Some(expected) = expected
        && check_file(path.clone(), expected)? == DiskState::Changed
    {
        return Err(FileError::ChangedOnDisk);
    }
    atomic::write(&path, &bytes).map_err(|e| describe(e, &path))?;
    Fingerprint::of(&path, &bytes).map_err(|e| describe(e, &path))
}

#[derive(Debug, Clone, Deserialize)]
pub struct WatchedFile {
    pub path: PathBuf,
    pub fingerprint: Fingerprint,
}

#[derive(Debug, Serialize)]
pub struct FileCheck {
    pub state: DiskState,
    /// Differs from the known one after the file changed or was merely touched.
    pub fingerprint: Option<Fingerprint>,
}

/// Looks for changes made by other programs.
#[tauri::command(async)]
pub fn check_files(files: Vec<WatchedFile>) -> Vec<FileCheck> {
    let check = |WatchedFile { path, fingerprint }| match fingerprint.refresh(&path) {
        Ok((state, fingerprint)) => FileCheck { state, fingerprint },
        // A file that cannot be read right now, for example a locked one, is not a change.
        Err(_) => FileCheck {
            state: DiskState::Unchanged,
            fingerprint: Some(fingerprint),
        },
    };
    files.into_iter().map(check).collect()
}

/// Reads what was appended to a file since `position`.
#[tauri::command(async)]
pub fn read_tail(
    path: PathBuf,
    encoding: String,
    position: Option<tail::Position>,
) -> Result<tail::Appended, FileError> {
    tail::read(&path, find_encoding(&encoding)?, position).map_err(|e| describe(e, &path))
}

/// Tells whether the file still matches the fingerprint.
fn check_file(path: PathBuf, fingerprint: Fingerprint) -> Result<DiskState, FileError> {
    fingerprint.compare(&path).map_err(|e| describe(e, &path))
}

fn find_encoding(name: &str) -> Result<&'static Encoding, FileError> {
    Encoding::for_label(name.as_bytes()).ok_or(FileError::UnknownEncoding)
}

fn describe(error: io::Error, path: &Path) -> FileError {
    // Windows reports directories as "access denied", so look at the path itself.
    if path.is_dir() {
        return FileError::IsDirectory;
    }
    match error.kind() {
        io::ErrorKind::NotFound => FileError::NotFound,
        io::ErrorKind::PermissionDenied => FileError::PermissionDenied,
        _ => FileError::Io {
            message: error.to_string(),
        },
    }
}

impl From<Unmappable> for FileError {
    fn from(Unmappable { character, line }: Unmappable) -> Self {
        Self::Unmappable { character, line }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn opens_edits_and_saves_in_the_original_format() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, b"\xcf\xf0\xe8\xe2\xe5\xf2, \xec\xe8\xf0\r\n").unwrap();
        let file = open_file(path.clone(), None, None).unwrap();
        assert_eq!(file.text, "Привет, мир\n");
        assert_eq!(file.format.encoding, "windows-1251");

        let saved = save_file(
            path.clone(),
            "мир\n".into(),
            file.format,
            Some(file.fingerprint),
        )
        .unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"\xec\xe8\xf0\r\n");
        assert_eq!(
            check_file(path.clone(), saved).unwrap(),
            DiskState::Unchanged
        );
    }

    #[test]
    fn never_overwrites_foreign_changes() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "mine").unwrap();
        let file = open_file(path.clone(), None, None).unwrap();
        fs::write(&path, "theirs").unwrap();

        let stale = Some(file.fingerprint);
        let error = save_file(path.clone(), "x".into(), file.format.clone(), stale).unwrap_err();
        assert_eq!(error, FileError::ChangedOnDisk);
        assert_eq!(fs::read(&path).unwrap(), b"theirs");

        save_file(path.clone(), "x".into(), file.format, None).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"x");
    }

    #[test]
    fn recreates_a_deleted_file() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "a").unwrap();
        let file = open_file(path.clone(), None, None).unwrap();
        fs::remove_file(&path).unwrap();
        save_file(
            path.clone(),
            "b".into(),
            file.format,
            Some(file.fingerprint),
        )
        .unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"b");
    }

    #[test]
    fn unmappable_text_leaves_the_file_intact() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "old").unwrap();
        let format = FileFormat {
            encoding: "IBM866".into(),
            bom: false,
            eol: Eol::Lf,
        };
        let error = save_file(path.clone(), "a\n€".into(), format, None).unwrap_err();
        assert_eq!(
            error,
            FileError::Unmappable {
                character: '€',
                line: 2
            }
        );
        assert_eq!(fs::read(&path).unwrap(), b"old");
    }

    #[test]
    fn checks_several_files_and_refreshes_touched_ones() {
        let dir = tempdir().unwrap();
        let [same, touched, changed, gone] =
            ["same", "touched", "changed", "gone"].map(|name| dir.path().join(name));
        let watched: Vec<WatchedFile> = [&same, &touched, &changed, &gone]
            .map(|path| {
                fs::write(path, "text").unwrap();
                let fingerprint = open_file(path.clone(), None, None).unwrap().fingerprint;
                WatchedFile {
                    path: path.clone(),
                    fingerprint,
                }
            })
            .into();
        let later = std::time::SystemTime::now() + std::time::Duration::from_secs(9);
        fs::File::options()
            .write(true)
            .open(&touched)
            .unwrap()
            .set_modified(later)
            .unwrap();
        fs::write(&changed, "other text").unwrap();
        fs::remove_file(&gone).unwrap();

        let checks = check_files(watched.clone());
        let states: Vec<_> = checks.iter().map(|check| check.state).collect();
        use DiskState::*;
        assert_eq!(states, [Unchanged, Unchanged, Changed, Missing]);
        assert_eq!(
            checks[0].fingerprint.as_ref(),
            Some(&watched[0].fingerprint)
        );
        assert_ne!(
            checks[1].fingerprint.as_ref(),
            Some(&watched[1].fingerprint)
        );
        let current = open_file(changed, None, None).unwrap().fingerprint;
        assert_eq!(checks[2].fingerprint, Some(current));
    }

    #[test]
    fn huge_files_are_opened_only_on_request() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("big");
        fs::File::create(&path)
            .unwrap()
            .set_len(LARGE_FILE + 1)
            .unwrap();
        let error = open_file(path.clone(), None, None).unwrap_err();
        assert_eq!(
            error,
            FileError::TooLarge {
                size: LARGE_FILE + 1
            }
        );
    }

    #[test]
    fn errors_are_typed() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("none");
        assert_eq!(
            open_file(missing.clone(), None, None).unwrap_err(),
            FileError::NotFound
        );
        assert_eq!(
            open_file(dir.path().into(), None, None).unwrap_err(),
            FileError::IsDirectory
        );
        assert_eq!(
            open_file(missing.clone(), Some("klingon".into()), None).unwrap_err(),
            FileError::UnknownEncoding
        );
        let error = FileError::Unmappable {
            character: '€',
            line: 2,
        };
        let expected = json!({ "kind": "unmappable", "character": "€", "line": 2 });
        assert_eq!(serde_json::to_value(error).unwrap(), expected);
    }
}
