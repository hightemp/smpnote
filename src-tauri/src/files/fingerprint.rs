//! Detects whether a file changed since it was last read or written.

use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path, time::UNIX_EPOCH};

/// Opaque to the frontend, which only stores it and passes it back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Fingerprint {
    modified_ms: u64,
    size: u64,
    hash: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiskState {
    Unchanged,
    Changed,
    Missing,
}

/// Reads a file together with the fingerprint of exactly those bytes.
pub fn read(path: &Path) -> io::Result<(Vec<u8>, Fingerprint)> {
    // The time is taken first: a concurrent write then shows up as a change, never as "unchanged".
    let modified_ms = modified_ms(&fs::metadata(path)?)?;
    let bytes = fs::read(path)?;
    let fingerprint = Fingerprint::new(modified_ms, &bytes);
    Ok((bytes, fingerprint))
}

impl Fingerprint {
    fn new(modified_ms: u64, bytes: &[u8]) -> Self {
        let hash = blake3::hash(bytes).to_hex().to_string();
        Self {
            modified_ms,
            size: bytes.len() as u64,
            hash,
        }
    }

    /// Fingerprint of a file that was just written with `bytes`.
    pub fn of(path: &Path, bytes: &[u8]) -> io::Result<Self> {
        Ok(Self::new(modified_ms(&fs::metadata(path)?)?, bytes))
    }

    /// Ignores the time, which changes when a file is merely touched or copied.
    pub fn same_content(&self, other: &Self) -> bool {
        self.size == other.size && self.hash == other.hash
    }

    /// Compares with the file on disk and returns its current fingerprint, if it exists.
    pub fn refresh(&self, path: &Path) -> io::Result<(DiskState, Option<Self>)> {
        match fs::metadata(path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Ok((DiskState::Missing, None));
            }
            result => {
                let metadata = result?;
                if metadata.len() == self.size && modified_ms(&metadata)? == self.modified_ms {
                    return Ok((DiskState::Unchanged, Some(self.clone())));
                }
            }
        }
        let current = read(path)?.1;
        let state = if self.same_content(&current) {
            DiskState::Unchanged
        } else {
            DiskState::Changed
        };
        Ok((state, Some(current)))
    }

    /// Compares with the file on disk, reading it only when size or time are inconclusive.
    pub fn compare(&self, path: &Path) -> io::Result<DiskState> {
        let metadata = match fs::metadata(path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(DiskState::Missing),
            result => result?,
        };
        if metadata.len() != self.size {
            return Ok(DiskState::Changed);
        }
        if modified_ms(&metadata)? == self.modified_ms {
            return Ok(DiskState::Unchanged);
        }
        let same = read(path)?.1.hash == self.hash;
        Ok(if same {
            DiskState::Unchanged
        } else {
            DiskState::Changed
        })
    }
}

fn modified_ms(metadata: &fs::Metadata) -> io::Result<u64> {
    let since_epoch = metadata
        .modified()?
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    Ok(since_epoch.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};
    use tempfile::tempdir;

    fn touch(path: &Path) {
        let later = SystemTime::now() + Duration::from_secs(5);
        fs::File::options()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(later)
            .unwrap();
    }

    #[test]
    fn tells_changed_from_touched_and_missing() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a");
        fs::write(&path, "one").unwrap();
        let (bytes, fingerprint) = read(&path).unwrap();
        assert_eq!(bytes, b"one");
        assert_eq!(fingerprint.compare(&path).unwrap(), DiskState::Unchanged);

        touch(&path);
        assert_eq!(
            fingerprint.compare(&path).unwrap(),
            DiskState::Unchanged,
            "same content"
        );

        fs::write(&path, "two").unwrap();
        touch(&path);
        assert_eq!(
            fingerprint.compare(&path).unwrap(),
            DiskState::Changed,
            "same size"
        );

        fs::remove_file(&path).unwrap();
        assert_eq!(fingerprint.compare(&path).unwrap(), DiskState::Missing);
    }
}
