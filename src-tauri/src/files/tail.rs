//! Reads what was appended to a growing file.

use encoding_rs::{Encoding, UTF_8, UTF_16BE, UTF_16LE};
use serde::{Deserialize, Serialize};
use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::Path,
};

const ANCHOR: usize = 64;

/// Where reading stopped. Opaque to the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Position {
    offset: u64,
    /// The last bytes before `offset`; if they differ next time, the file was replaced.
    anchor: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Appended {
    /// Line breaks are converted to `\n`.
    pub text: String,
    pub position: Position,
    /// The file was truncated or replaced: `text` is its whole content.
    pub restarted: bool,
}

/// Reads from `position`, or everything without one. Incomplete characters are left for later.
pub fn read(
    path: &Path,
    encoding: &'static Encoding,
    position: Option<Position>,
) -> io::Result<Appended> {
    let mut file = File::open(path)?;
    let position = match position {
        Some(position) if continues(&mut file, &position)? => Some(position),
        _ => None,
    };
    let restarted = position.is_none();
    let Position { offset, mut anchor } = position.unwrap_or(Position {
        offset: 0,
        anchor: Vec::new(),
    });
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)?;
    bytes.truncate(complete_length(&bytes, encoding));

    let marked = Encoding::for_bom(&bytes).filter(|_| offset == 0);
    let content = &bytes[marked.map_or(0, |(_, length)| length)..];
    let text = encoding.decode_without_bom_handling(content).0;
    let text = text.replace("\r\n", "\n").replace('\r', "\n");

    anchor.extend(&bytes);
    let anchor = anchor.split_off(anchor.len().saturating_sub(ANCHOR));
    let position = Position {
        offset: offset + bytes.len() as u64,
        anchor,
    };
    Ok(Appended {
        text,
        position,
        restarted,
    })
}

/// Tells whether the file still has the same bytes before the position.
fn continues(file: &mut File, Position { offset, anchor }: &Position) -> io::Result<bool> {
    if file.metadata()?.len() < *offset {
        return Ok(false);
    }
    file.seek(SeekFrom::Start(offset - anchor.len() as u64))?;
    let mut before = vec![0; anchor.len()];
    file.read_exact(&mut before)?;
    Ok(before == *anchor)
}

/// Length of the part that ends with a whole character and not in the middle of `\r\n`.
fn complete_length(bytes: &[u8], encoding: &'static Encoding) -> usize {
    if encoding == UTF_16LE || encoding == UTF_16BE {
        let unit = |end: usize| {
            let pair = [bytes[end - 2], bytes[end - 1]];
            if encoding == UTF_16LE {
                u16::from_le_bytes(pair)
            } else {
                u16::from_be_bytes(pair)
            }
        };
        let even = bytes.len() & !1;
        let waits = even >= 2 && matches!(unit(even), 0xD800..=0xDBFF | 0x0D);
        return if waits { even - 2 } else { even };
    }
    let whole = if encoding == UTF_8 {
        let starts_unfinished = |back: &usize| {
            let needed = match bytes[bytes.len() - back] {
                0xC2..=0xDF => 2,
                0xE0..=0xEF => 3,
                0xF0..=0xF4 => 4,
                _ => 0,
            };
            needed > *back
        };
        let unfinished = (1..=bytes.len().min(3)).find(starts_unfinished);
        bytes.len() - unfinished.unwrap_or(0)
    } else if encoding.is_single_byte() {
        bytes.len()
    } else {
        // In other multi-byte encodings only a line break is a certain boundary.
        bytes
            .iter()
            .rposition(|&byte| byte == b'\n')
            .map_or(0, |index| index + 1)
    };
    if bytes[..whole].ends_with(b"\r") {
        whole - 1
    } else {
        whole
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use encoding_rs::WINDOWS_1251;
    use std::{fs, io::Write, path::PathBuf};
    use tempfile::{TempDir, tempdir};

    fn file(content: &[u8]) -> (TempDir, PathBuf) {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        fs::write(&path, content).unwrap();
        (dir, path)
    }

    fn append(path: &Path, bytes: &[u8]) {
        fs::File::options()
            .append(true)
            .open(path)
            .unwrap()
            .write_all(bytes)
            .unwrap();
    }

    #[test]
    fn returns_only_what_is_new() {
        let (_dir, path) = file("начало\r\n".as_bytes());
        let first = read(&path, UTF_8, None).unwrap();
        assert_eq!((first.text.as_str(), first.restarted), ("начало\n", true));
        append(&path, "ещё\r\n".as_bytes());
        let second = read(&path, UTF_8, Some(first.position)).unwrap();
        assert_eq!((second.text.as_str(), second.restarted), ("ещё\n", false));
        let third = read(&path, UTF_8, Some(second.position.clone())).unwrap();
        assert_eq!((third.text.as_str(), third.position), ("", second.position));
    }

    #[test]
    fn waits_for_the_rest_of_characters_and_line_breaks() {
        let (_dir, path) = file(b"");
        let mut position = read(&path, UTF_8, None).unwrap().position;
        let mut text = String::new();
        for byte in "ж😀\r\nx".as_bytes() {
            append(&path, &[*byte]);
            let part = read(&path, UTF_8, Some(position)).unwrap();
            assert!(!part.restarted);
            text += &part.text;
            position = part.position;
        }
        assert_eq!(text, "ж😀\nx");
    }

    #[test]
    fn handles_other_encodings_and_marks() {
        let (_dir, path) = file(b"\xff\xfea\0");
        let first = read(&path, UTF_16LE, None).unwrap();
        assert_eq!(first.text, "a");
        append(&path, b"\x3d\xd8\x00");
        let second = read(&path, UTF_16LE, Some(first.position)).unwrap();
        assert_eq!(second.text, "");
        append(&path, b"\xde");
        assert_eq!(
            read(&path, UTF_16LE, Some(second.position)).unwrap().text,
            "😀"
        );

        let (_dir, path) = file(b"\xe4\xe0");
        assert_eq!(read(&path, WINDOWS_1251, None).unwrap().text, "да");
    }

    #[test]
    fn notices_truncation_and_rotation() {
        let (_dir, path) = file(b"old old\n");
        let position = read(&path, UTF_8, None).unwrap().position;
        fs::write(&path, "new\n").unwrap();
        let shorter = read(&path, UTF_8, Some(position.clone())).unwrap();
        assert_eq!((shorter.text.as_str(), shorter.restarted), ("new\n", true));
        fs::write(&path, "another and longer\n").unwrap();
        let longer = read(&path, UTF_8, Some(position)).unwrap();
        assert_eq!(
            (longer.text.as_str(), longer.restarted),
            ("another and longer\n", true)
        );
    }
}
