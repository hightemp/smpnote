//! Search in the files of a folder.

use crate::files::text;
use fancy_regex::Regex;
use ignore::{WalkBuilder, WalkParallel, WalkState, overrides::OverrideBuilder};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed},
};
use tauri::{State, ipc::Channel};

const MAX_LINES: usize = 5000;
const MAX_FILE: u64 = 100_000_000;
/// Longest line shown in the results, in characters.
const MAX_LINE_LENGTH: usize = 400;
/// Characters shown before the first match of a longer line.
const CONTEXT: usize = 50;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub folder: PathBuf,
    /// Comma separated patterns such as `*.ts, !*.test.ts`; empty for all files.
    pub mask: String,
    /// Text to find, or a regular expression.
    pub search: String,
    pub regexp: bool,
    pub case_sensitive: bool,
    pub whole_word: bool,
    /// Also search hidden files and those excluded by `.gitignore`.
    pub all_files: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Line {
    /// 1-based.
    pub number: usize,
    /// Offset of `text` in the document, in UTF-16 units like everywhere in the editor.
    pub from: usize,
    pub text: String,
    /// Ranges inside `text`, in UTF-16 units.
    pub matches: Vec<(usize, usize)>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FileMatches {
    pub path: String,
    pub count: usize,
    pub lines: Vec<Line>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Summary {
    /// Number of files that were searched.
    pub files: usize,
    /// False when the search was cancelled or found too much.
    pub complete: bool,
}

/// Calls `found` for every file with matches, in no particular order.
pub fn search(
    request: &Request,
    cancelled: &(dyn Fn() -> bool + Sync),
    found: &(dyn Fn(FileMatches) + Sync),
) -> Result<Summary, String> {
    let pattern = compile(request)?;
    let files = AtomicUsize::new(0);
    let lines = AtomicUsize::new(0);
    let complete = AtomicBool::new(true);
    walk(request)?.run(|| {
        Box::new(|entry| {
            if cancelled() || lines.load(Relaxed) >= MAX_LINES {
                complete.store(false, Relaxed);
                return WalkState::Quit;
            }
            // Unreadable folders and files are skipped; there is nothing to show for them.
            let Ok(entry) = entry else {
                return WalkState::Continue;
            };
            if !entry.file_type().is_some_and(|kind| kind.is_file()) {
                return WalkState::Continue;
            }
            if entry
                .metadata()
                .is_ok_and(|metadata| metadata.len() > MAX_FILE)
            {
                complete.store(false, Relaxed);
                return WalkState::Continue;
            }
            let Ok(bytes) = std::fs::read(entry.path()) else {
                return WalkState::Continue;
            };
            files.fetch_add(1, Relaxed);
            let text = text::decode(&bytes, None).text;
            if text.contains('\0') {
                return WalkState::Continue;
            }
            let (count, found_lines) = find_lines(&text, &pattern);
            if count > 0 {
                let before = lines.fetch_add(found_lines.len(), Relaxed);
                let room = MAX_LINES.saturating_sub(before);
                if found_lines.len() > room {
                    complete.store(false, Relaxed);
                }
                let path = entry.path().to_string_lossy().into_owned();
                let lines = found_lines.into_iter().take(room).collect();
                found(FileMatches { path, count, lines });
            }
            WalkState::Continue
        })
    });
    Ok(Summary {
        files: files.into_inner(),
        complete: complete.into_inner(),
    })
}

/// Builds the same pattern as the search inside documents does.
fn compile(request: &Request) -> Result<Regex, String> {
    let mut pattern = if request.regexp {
        request.search.clone()
    } else {
        fancy_regex::escape(&request.search).into_owned()
    };
    if request.whole_word {
        pattern = format!(r"(?<![\p{{L}}\p{{N}}_])(?:{pattern})(?![\p{{L}}\p{{N}}_])");
    }
    let flags = if request.case_sensitive {
        "(?m)"
    } else {
        "(?mi)"
    };
    Regex::new(&format!("{flags}{pattern}")).map_err(|error| error.to_string())
}

fn walk(request: &Request) -> Result<WalkParallel, String> {
    if !request.folder.is_dir() {
        return Err(format!("{} is not a folder", request.folder.display()));
    }
    let mut masks = OverrideBuilder::new(&request.folder);
    for mask in request
        .mask
        .split(',')
        .map(str::trim)
        .filter(|mask| !mask.is_empty())
    {
        masks.add(mask).map_err(|error| error.to_string())?;
    }
    let masks = masks.build().map_err(|error| error.to_string())?;
    Ok(WalkBuilder::new(&request.folder)
        .standard_filters(!request.all_files)
        .require_git(false)
        .overrides(masks)
        .filter_entry(|entry| entry.file_name() != ".git")
        .build_parallel())
}

/// Returns the number of matches and the lines on which they start.
fn find_lines(text: &str, pattern: &Regex) -> (usize, Vec<Line>) {
    let mut count = 0;
    let mut lines: Vec<Line> = Vec::new();
    let mut current: Option<CurrentLine> = None;
    // A pattern that is too expensive for some text ends the search in that file.
    for found in pattern.find_iter(text).map_while(Result::ok) {
        count += 1;
        let line = match current.take() {
            Some(line) if found.start() <= line.end => line,
            previous => {
                lines.extend(previous.as_ref().map(|line| line.finish(text)));
                CurrentLine::containing(text, found.start(), previous)
            }
        };
        let end = found.end().min(line.end);
        current = Some(line.with_match(found.start(), end));
    }
    lines.extend(current.map(|line| line.finish(text)));
    (count, lines)
}

/// A line while its matches are collected. Positions are in bytes unless stated otherwise.
struct CurrentLine {
    number: usize,
    start: usize,
    end: usize,
    /// `start` in UTF-16 units.
    from: usize,
    matches: Vec<(usize, usize)>,
}

impl CurrentLine {
    /// Counts on from the previous line, so long texts are read only once.
    fn containing(text: &str, position: usize, previous: Option<Self>) -> Self {
        let start = text[..position].rfind('\n').map_or(0, |index| index + 1);
        let end = text[position..]
            .find('\n')
            .map_or(text.len(), |index| position + index);
        let (number, counted, from) =
            previous.map_or((1, 0, 0), |line| (line.number, line.start, line.from));
        let between = &text[counted..start];
        Self {
            number: number + between.matches('\n').count(),
            start,
            end,
            from: from + utf16_length(between),
            matches: Vec::new(),
        }
    }

    fn with_match(mut self, from: usize, to: usize) -> Self {
        self.matches.push((from, to));
        self
    }

    /// Converts to UTF-16 units and cuts very long lines around the first match.
    fn finish(&self, text: &str) -> Line {
        let first = self.matches[0].0;
        let back = text[self.start..first]
            .char_indices()
            .rev()
            .take(CONTEXT)
            .last();
        let start = back.map_or(first, |(index, _)| self.start + index);
        let start = if start - self.start < CONTEXT {
            self.start
        } else {
            start
        };
        let end = text[start..self.end]
            .char_indices()
            .nth(MAX_LINE_LENGTH)
            .map_or(self.end, |(index, _)| start + index);
        let units = |position: usize| utf16_length(&text[start..position.min(end)]);
        Line {
            number: self.number,
            from: self.from + utf16_length(&text[self.start..start]),
            text: text[start..end].to_owned(),
            matches: self
                .matches
                .iter()
                .filter(|(from, _)| *from < end || *from == first)
                .map(|(from, to)| (units(*from), units(*to)))
                .collect(),
        }
    }
}

fn utf16_length(text: &str) -> usize {
    text.chars().map(char::len_utf16).sum()
}

/// Identifies the latest search. Starting or cancelling one ends those before it.
#[derive(Default)]
pub struct Searches(AtomicUsize);

#[tauri::command(async)]
pub fn search_files(
    searches: State<'_, Searches>,
    request: Request,
    found: Channel<FileMatches>,
) -> Result<Summary, String> {
    let id = searches.0.fetch_add(1, Relaxed) + 1;
    let cancelled = || searches.0.load(Relaxed) != id;
    search(&request, &cancelled, &|file| {
        let _ = found.send(file);
    })
}

#[tauri::command]
pub fn cancel_search(searches: State<'_, Searches>) {
    searches.0.fetch_add(1, Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::Path, sync::Mutex};
    use tempfile::{TempDir, tempdir};

    fn folder(files: &[(&str, &[u8])]) -> TempDir {
        let dir = tempdir().unwrap();
        for (path, content) in files {
            let path = dir.path().join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, content).unwrap();
        }
        dir
    }

    fn request(folder: &Path, search: &str) -> Request {
        Request {
            folder: folder.into(),
            mask: String::new(),
            search: search.into(),
            regexp: false,
            case_sensitive: false,
            whole_word: false,
            all_files: false,
        }
    }

    fn run(request: &Request) -> (Summary, Vec<FileMatches>) {
        let found = Mutex::new(Vec::new());
        let summary = search(request, &|| false, &|file| found.lock().unwrap().push(file)).unwrap();
        let mut found = found.into_inner().unwrap();
        found.sort_by(|a, b| a.path.cmp(&b.path));
        (summary, found)
    }

    fn names(request: &Request) -> Vec<String> {
        let name = |file: FileMatches| {
            let path = Path::new(&file.path)
                .strip_prefix(&request.folder)
                .unwrap()
                .to_owned();
            path.to_string_lossy().replace('\\', "/")
        };
        run(request).1.into_iter().map(name).collect()
    }

    #[test]
    fn finds_text_in_any_encoding() {
        let dir = folder(&[
            ("a.txt", "нет\r\nещё дом и Дом".as_bytes()),
            ("sub/b.txt", b"\xff\xfe\x34\x04\x3e\x04\x3c\x04"),
            ("c.txt", "ничего".as_bytes()),
        ]);
        let (summary, found) = run(&request(dir.path(), "дом"));
        assert_eq!(
            summary,
            Summary {
                files: 3,
                complete: true
            }
        );
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].count, 2);
        let line = Line {
            number: 2,
            from: 4,
            text: "ещё дом и Дом".into(),
            matches: vec![(4, 7), (10, 13)],
        };
        assert_eq!(found[0].lines, [line]);
    }

    #[test]
    fn counts_offsets_like_the_editor() {
        let dir = folder(&[("a", "😀\n😀x".as_bytes())]);
        let (_, found) = run(&request(dir.path(), "x"));
        assert_eq!(
            (found[0].lines[0].from, &found[0].lines[0].matches[..]),
            (3, &[(2, 3)][..])
        );
    }

    #[test]
    fn supports_words_case_and_regular_expressions() {
        let dir = folder(&[("a", "дом домик\nкот. кот+".as_bytes())]);
        let count = |change: &dyn Fn(&mut Request)| {
            let mut request = request(dir.path(), "дом");
            change(&mut request);
            run(&request).1.iter().map(|file| file.count).sum::<usize>()
        };
        assert_eq!(count(&|_| ()), 2);
        assert_eq!(count(&|r| r.whole_word = true), 1);
        assert_eq!(
            count(&|r| (r.search, r.case_sensitive) = ("Дом".into(), true)),
            0
        );
        assert_eq!(count(&|r| r.search = "кот+".into()), 1);
        assert_eq!(
            count(&|r| (r.search, r.regexp) = ("^к\\p{L}+".into(), true)),
            1
        );
        assert_eq!(
            count(&|r| (r.search, r.regexp) = ("(о)(?=т)\\w".into(), true)),
            2
        );
        assert_eq!(
            count(&|r| (r.search, r.regexp) = ("домик\\nкот".into(), true)),
            1
        );
    }

    #[test]
    fn reports_a_broken_pattern_and_a_missing_folder() {
        let dir = folder(&[]);
        let mut broken = request(dir.path(), "(");
        broken.regexp = true;
        assert!(search(&broken, &|| false, &|_| ()).is_err());
        assert!(search(&request(&dir.path().join("none"), "a"), &|| false, &|_| ()).is_err());
    }

    #[test]
    fn respects_masks_and_ignored_files() {
        let dir = folder(&[
            (".gitignore", b"build/"),
            (".hidden", b"x"),
            ("build/out.js", b"x"),
            ("src/a.js", b"x"),
            ("src/a.test.js", b"x"),
            ("src/b.md", b"x"),
        ]);
        let mut request = request(dir.path(), "x");
        assert_eq!(names(&request), ["src/a.js", "src/a.test.js", "src/b.md"]);
        request.mask = "*.js, !*.test.js".into();
        assert_eq!(names(&request), ["src/a.js"]);
        request.mask = "*.js".into();
        request.all_files = true;
        assert_eq!(
            names(&request),
            ["build/out.js", "src/a.js", "src/a.test.js"]
        );
    }

    #[test]
    fn skips_binary_files() {
        let dir = folder(&[("a.bin", b"x\0\0\x01x"), ("b.txt", b"x")]);
        assert_eq!(names(&request(dir.path(), "x")), ["b.txt"]);
    }

    #[test]
    fn can_be_cancelled_and_stops_after_too_many_lines() {
        let dir = folder(&[("a", "x\n".repeat(MAX_LINES + 10).as_bytes()), ("b", b"x")]);
        let request = request(dir.path(), "x");
        assert!(
            !search(&request, &|| true, &|_| panic!("cancelled"))
                .unwrap()
                .complete
        );
        let (summary, found) = run(&request);
        assert!(!summary.complete);
        assert!(found.iter().map(|file| file.lines.len()).sum::<usize>() <= MAX_LINES + 1);
    }

    #[test]
    fn shortens_very_long_lines() {
        let dir = folder(&[(
            "a",
            format!("{}needle{}", "ж".repeat(5000), "y".repeat(5000)).as_bytes(),
        )]);
        let (_, found) = run(&request(dir.path(), "needle"));
        let line = &found[0].lines[0];
        assert!(line.text.chars().count() <= 400);
        let (from, to) = line.matches[0];
        assert_eq!(
            line.text
                .chars()
                .skip(from)
                .take(to - from)
                .collect::<String>(),
            "needle"
        );
        assert_eq!(line.from + from, 5000);
    }
}
