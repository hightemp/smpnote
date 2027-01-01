<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="">
</p>

<h1 align="center">smpnote</h1>

<p align="center">A lightweight tabbed text editor for Windows, macOS and Linux<br>that never loses your input.</p>

<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a></p>

<p align="center">
  <a href="https://github.com/hightemp/smpnote/releases"><img alt="Release" src="https://img.shields.io/github/v/release/hightemp/smpnote?include_prereleases&label=release&color=1f5fd6"></a>
  <a href="https://github.com/hightemp/smpnote/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/hightemp/smpnote/ci.yml?branch=main&label=CI"></a>
  <a href="https://github.com/hightemp/smpnote/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/hightemp/smpnote/total?color=1f5fd6"></a>
  <img alt="Windows, macOS, Linux" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-57606a">
  <a href="https://tauri.app"><img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8db?logo=tauri&logoColor=white"></a>
  <a href="https://svelte.dev"><img alt="Svelte 5" src="https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2ea043"></a>
</p>

<p align="center">
  <img src="docs/screenshot-dark.png" alt="smpnote with syntax highlighting, two panes and the document map">
</p>

Close the program at any moment, without questions. The next time you start it, every tab is back,
including untitled ones and files with unsaved changes. They are still marked as unsaved, and your
files on disk are never touched until you save.

## Features

- Tabs that can be moved, pinned and reopened after closing
- Syntax highlighting for more than 80 languages
- Search and replace with regular expressions, in all open tabs, and search in the files of a folder
- Several cursors, column selection, a column editor, sorting and other operations on lines
- Bookmarks and colored marks
- Two panes, a document map, folding, line wrapping, zoom
- UTF-8, UTF-16 and legacy encodings, all kinds of line breaks
- Notices changes made by other programs and follows growing log files
- Four themes, custom shortcuts, English and Russian interface

## Installation

Download the file for your system from the
[releases page](https://github.com/hightemp/smpnote/releases).

| System             | File                       | Note                             |
| ------------------ | -------------------------- | -------------------------------- |
| Windows 10 and 11  | `smpnote_…_x64-setup.exe`  |                                  |
| Debian, Ubuntu     | `smpnote_…_amd64.deb`      | Needs WebKitGTK 4.1              |
| Other Linux        | `smpnote_…_amd64.AppImage` | Make it executable, then run it  |
| macOS 12 and later | `smpnote_…_universal.dmg`  | **Not yet tested on a real Mac** |

The installers are not signed, so the systems show a warning:

- **Windows:** choose _More info_, then _Run anyway_.
- **macOS:** try to open the program once, then allow it in _System Settings → Privacy & Security_.

You can compare the downloaded file with `SHA256SUMS.txt` from the same release.

## Good to know

- To bring unsaved text back, smpnote stores it on your computer **unencrypted**, together with the
  undo history. You can switch this off in the settings, which deletes the stored copies.
- After a crash, at most about the last two seconds of typing are lost; with texts of more than
  5 million characters, up to 15 seconds.
- In the editor, Tab inserts an indentation. To leave the editor with the keyboard, press Escape
  and then Tab. F10 opens the menu.
- On Linux, if the window stays empty or flickers, set _Drawing_ to _Safe_ in the settings. With the
  NVIDIA driver this is the default.
- smpnote does not use the network.
- `SMPNOTE_DATA_DIR` sets the folder for settings and the session, for example for portable use.

## Shortcuts

On macOS, use Cmd instead of Ctrl. All of these can be changed in the settings.

| Keys                     | Action                                 |
| ------------------------ | -------------------------------------- |
| Ctrl+N, Ctrl+O, Ctrl+S   | New, open, save                        |
| Ctrl+Alt+S, Ctrl+Shift+S | Save as, save all                      |
| Ctrl+W, Ctrl+Shift+T     | Close tab, reopen closed tab           |
| Ctrl+F, Ctrl+H, F3       | Find, replace, find next               |
| Ctrl+Shift+F, Ctrl+Alt+F | Find in files, find in all tabs        |
| Ctrl+G                   | Go to line                             |
| Ctrl+D, Alt+Up, Alt+Down | Duplicate line, move line              |
| Ctrl+Shift+D             | Select next occurrence                 |
| Alt+C                    | Column editor                          |
| Ctrl+F2, F2              | Toggle bookmark, next bookmark         |
| Ctrl+\\, F8              | Split the window, go to the other pane |
| Ctrl+,                   | Settings                               |

## Development

You need Node.js 22, pnpm, Rust and the
[system packages for Tauri](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm tauri dev     # run with live reload
pnpm check         # formatting, linters, types and unit tests
pnpm tauri build   # installers for your system
pnpm test:e2e      # end-to-end tests of the release build, needs tauri-driver
```

The interface is written in Svelte 5 and TypeScript around CodeMirror 6. Files, encodings, the
session and search in folders are handled in Rust. To add a language to the interface, copy
`src/lib/i18n/locales/en.json` and translate it.

## License

[MIT](LICENSE)
