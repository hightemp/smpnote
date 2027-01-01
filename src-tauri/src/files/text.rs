//! Conversion between raw bytes and editor text.

use chardetng::{EncodingDetector, Iso2022JpDetection, Utf8Detection};
use encoding_rs::{Encoding, KOI8_R, KOI8_U, UTF_8, UTF_16BE, UTF_16LE};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    Lf,
    Crlf,
    Cr,
}

/// How a text is stored on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Format {
    pub encoding: &'static Encoding,
    pub bom: bool,
    pub eol: Eol,
}

#[derive(Debug)]
pub struct Decoded {
    /// Text with every line break converted to `\n`.
    pub text: String,
    pub format: Format,
    /// The file mixes line break styles; saving will unify them to `format.eol`.
    pub mixed_eol: bool,
    /// Saving would corrupt the file: it is binary or does not fit the encoding.
    pub read_only: bool,
}

/// A character that the target encoding cannot represent.
#[derive(Debug, PartialEq, Eq)]
pub struct Unmappable {
    pub character: char,
    /// 1-based line number.
    pub line: usize,
}

impl Eol {
    fn native() -> Self {
        if cfg!(windows) { Self::Crlf } else { Self::Lf }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Lf => "\n",
            Self::Crlf => "\r\n",
            Self::Cr => "\r",
        }
    }
}

/// Decodes `bytes` using `forced` or, when it is absent, a detected encoding.
pub fn decode(bytes: &[u8], forced: Option<&'static Encoding>) -> Decoded {
    let marked = Encoding::for_bom(bytes).filter(|(found, _)| forced.is_none_or(|f| f == *found));
    let (encoding, bom_length) = marked.unwrap_or_else(|| {
        let encoding = forced.unwrap_or_else(|| detect(bytes));
        (encoding, 0)
    });
    let content = &bytes[bom_length..];
    let (raw, malformed) = encoding.decode_without_bom_handling(content);
    let lossless = !malformed
        && (is_unicode(encoding)
            || encode_raw(&raw, encoding).is_ok_and(|encoded| encoded == content));
    let read_only = !lossless || raw.contains('\0');
    let (text, eol, mixed_eol) = normalize_line_breaks(raw.into_owned());
    let format = Format {
        encoding,
        bom: bom_length > 0,
        eol,
    };
    Decoded {
        text,
        format,
        mixed_eol,
        read_only,
    }
}

/// Encodes editor text (with `\n` line breaks) for writing to disk.
pub fn encode(text: &str, format: Format) -> Result<Vec<u8>, Unmappable> {
    let text = match format.eol {
        Eol::Lf => Cow::Borrowed(text),
        eol => Cow::Owned(text.replace('\n', eol.as_str())),
    };
    let content = encode_raw(&text, format.encoding).map_err(|character| {
        let position = text.find(character).unwrap_or_default();
        let line = 1 + text[..position].matches(format.eol.as_str()).count();
        Unmappable { character, line }
    })?;
    if !format.bom {
        return Ok(content);
    }
    let mut bytes = bom(format.encoding).to_vec();
    bytes.extend(content);
    Ok(bytes)
}

fn is_unicode(encoding: &'static Encoding) -> bool {
    [UTF_8, UTF_16LE, UTF_16BE].contains(&encoding)
}

fn bom(encoding: &'static Encoding) -> &'static [u8] {
    if encoding == UTF_8 {
        b"\xEF\xBB\xBF"
    } else if encoding == UTF_16LE {
        b"\xFF\xFE"
    } else if encoding == UTF_16BE {
        b"\xFE\xFF"
    } else {
        b""
    }
}

fn detect(bytes: &[u8]) -> &'static Encoding {
    if bytes.contains(&0)
        && let Some(encoding) = detect_utf16(bytes)
    {
        return encoding;
    }
    if std::str::from_utf8(bytes).is_ok() {
        return UTF_8;
    }
    let mut detector = EncodingDetector::new(Iso2022JpDetection::Deny);
    detector.feed(bytes, true);
    let guess = detector.guess(None, Utf8Detection::Deny);
    // The detector never reports KOI8-R; prefer it unless the Ukrainian letters are present.
    if guess == KOI8_U && KOI8_U.decode(bytes).0 == KOI8_R.decode(bytes).0 {
        return KOI8_R;
    }
    guess
}

/// UTF-16 text without a BOM has zero bytes (from ASCII characters) only in the high halves.
fn detect_utf16(bytes: &[u8]) -> Option<&'static Encoding> {
    let zeros_at = |offset| bytes.iter().skip(offset).step_by(2).any(|&byte| byte == 0);
    let encoding = match (zeros_at(0), zeros_at(1)) {
        (false, true) => UTF_16LE,
        (true, false) => UTF_16BE,
        _ => return None,
    };
    let (text, malformed) = encoding.decode_without_bom_handling(bytes);
    let control = |c: char| c.is_control() && !matches!(c, '\t' | '\n' | '\r' | '\x0C');
    (!malformed && !text.contains(control)).then_some(encoding)
}

/// Returns the first character that does not fit the encoding as an error.
fn encode_raw(text: &str, encoding: &'static Encoding) -> Result<Vec<u8>, char> {
    // encoding_rs follows the web standard and refuses to produce UTF-16.
    if encoding == UTF_16LE {
        return Ok(text.encode_utf16().flat_map(u16::to_le_bytes).collect());
    }
    if encoding == UTF_16BE {
        return Ok(text.encode_utf16().flat_map(u16::to_be_bytes).collect());
    }
    let (bytes, _, unmappable) = encoding.encode(text);
    if unmappable {
        let fails = |c: &char| encoding.encode(c.encode_utf8(&mut [0; 4])).2;
        return Err(text
            .chars()
            .find(fails)
            .unwrap_or(char::REPLACEMENT_CHARACTER));
    }
    Ok(bytes.into_owned())
}

fn normalize_line_breaks(text: String) -> (String, Eol, bool) {
    let crlf = text.matches("\r\n").count();
    let cr = text.matches('\r').count() - crlf;
    let lf = text.matches('\n').count() - crlf;
    let counts = [(lf, Eol::Lf), (crlf, Eol::Crlf), (cr, Eol::Cr)];
    let mixed = counts.iter().filter(|(count, _)| *count > 0).count() > 1;
    let eol = match counts.into_iter().max_by_key(|(count, _)| *count) {
        Some((count, eol)) if count > 0 => eol,
        _ => Eol::native(),
    };
    let text = if crlf > 0 {
        text.replace("\r\n", "\n")
    } else {
        text
    };
    let text = if cr > 0 {
        text.replace('\r', "\n")
    } else {
        text
    };
    (text, eol, mixed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use encoding_rs::*;

    const RUSSIAN: &str = "Съешь ещё этих мягких французских булок, да выпей чаю.\n";

    fn format(encoding: &'static Encoding, bom: bool, eol: Eol) -> Format {
        Format { encoding, bom, eol }
    }

    #[test]
    fn round_trips_every_supported_format() {
        let encodings = [UTF_8, UTF_16LE, UTF_16BE, WINDOWS_1251, KOI8_R, IBM866];
        for encoding in encodings {
            for eol in [Eol::Lf, Eol::Crlf, Eol::Cr] {
                let unicode = [UTF_8, UTF_16LE, UTF_16BE].contains(&encoding);
                for bom in if unicode {
                    vec![false, true]
                } else {
                    vec![false]
                } {
                    let format = format(encoding, bom, eol);
                    let bytes = encode(&RUSSIAN.repeat(3), format).unwrap();
                    let decoded = decode(&bytes, None);
                    assert_eq!(decoded.text, RUSSIAN.repeat(3), "{format:?}");
                    assert_eq!(decoded.format, format);
                    assert!(!decoded.read_only && !decoded.mixed_eol, "{format:?}");
                }
            }
        }
    }

    #[test]
    fn stores_utf16_with_surrogates() {
        let bytes = encode("a😀", format(UTF_16LE, true, Eol::Lf)).unwrap();
        assert_eq!(bytes, [0xFF, 0xFE, b'a', 0, 0x3D, 0xD8, 0x00, 0xDE]);
    }

    #[test]
    fn honours_a_forced_encoding() {
        let bytes = encode(RUSSIAN, format(KOI8_R, false, Eol::Lf)).unwrap();
        let decoded = decode(&bytes, Some(WINDOWS_1251));
        assert_eq!(decoded.format.encoding, WINDOWS_1251);
        assert_ne!(decoded.text, RUSSIAN);
        assert!(!decoded.read_only, "single-byte encodings are lossless");
    }

    #[test]
    fn empty_file_is_plain_utf8() {
        let decoded = decode(b"", None);
        assert_eq!(
            (decoded.text.as_str(), decoded.format.encoding),
            ("", UTF_8)
        );
        assert!(!decoded.format.bom && !decoded.read_only);
        let native = if cfg!(windows) { Eol::Crlf } else { Eol::Lf };
        assert_eq!(decoded.format.eol, native);
    }

    #[test]
    fn mixed_line_breaks_use_the_most_common_style() {
        let decoded = decode(b"a\r\nb\r\nc\nd", None);
        assert_eq!(decoded.text, "a\nb\nc\nd");
        assert_eq!(decoded.format.eol, Eol::Crlf);
        assert!(decoded.mixed_eol);
    }

    #[test]
    fn binary_files_are_read_only() {
        assert!(decode(b"\x7fELF\x02\x01\x01\0\0\0\0\x03\0\x3e\0rest", None).read_only);
    }

    #[test]
    fn undecodable_bytes_are_read_only() {
        assert!(decode(b"ok \xff\xfe\xfd", Some(UTF_8)).read_only);
        assert!(decode(b"\xff\xfea\0b", None).read_only, "odd UTF-16 length");
        assert!(
            decode(b"\xff\xfe\x00\xd8", None).read_only,
            "lone surrogate"
        );
    }

    #[test]
    fn reports_the_first_unmappable_character() {
        let error = encode("да\nнет €\n漢", format(KOI8_R, false, Eol::Lf)).unwrap_err();
        assert_eq!(
            error,
            Unmappable {
                character: '€',
                line: 2
            }
        );
    }
}
