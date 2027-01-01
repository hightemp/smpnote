<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="">
</p>

<h1 align="center">smpnote</h1>

<p align="center">Лёгкий текстовый редактор с вкладками для Windows, macOS и Linux,<br>который не теряет введённое.</p>

<p align="center"><a href="README.md">English</a> · <b>Русский</b></p>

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
  <img src="docs/screenshot-dark.png" alt="smpnote с подсветкой синтаксиса, двумя областями и картой документа">
</p>

Программу можно закрыть в любой момент, вопросов не будет. При следующем запуске вернутся все
вкладки, в том числе безымянные и с несохранёнными изменениями. Они по-прежнему будут помечены как
несохранённые, а файлы на диске не изменятся, пока вы сами их не сохраните.

## Возможности

- Вкладки можно перемещать, закреплять и возвращать после закрытия
- Подсветка синтаксиса больше чем для 80 языков
- Поиск и замена с регулярными выражениями, во всех открытых вкладках, поиск по файлам в папке
- Несколько курсоров, выделение столбцом, редактор столбца, сортировка и другие операции со строками
- Закладки и цветные пометки
- Две области, карта документа, сворачивание, перенос строк, масштаб
- UTF-8, UTF-16 и старые кодировки, любые концы строк
- Замечает изменения файлов другими программами, следит за растущими логами
- Четыре темы, свои горячие клавиши, интерфейс на русском и английском

## Установка

Скачайте файл для своей системы со
[страницы выпусков](https://github.com/hightemp/smpnote/releases).

| Система | Файл | Примечание |
|---|---|---|
| Windows 10 и 11 | `smpnote_…_x64-setup.exe` | |
| Debian, Ubuntu | `smpnote_…_amd64.deb` | Нужен WebKitGTK 4.1 |
| Другие Linux | `smpnote_…_amd64.AppImage` | Сделайте исполняемым и запустите |
| macOS 12 и новее | `smpnote_…_universal.dmg` | **На настоящем Mac ещё не проверялся** |

Установщики не подписаны, поэтому системы покажут предупреждение:

- **Windows:** нажмите «Подробнее», затем «Выполнить в любом случае».
- **macOS:** попробуйте открыть программу, затем разрешите её в «Системные настройки → Конфиденциальность и безопасность».

Скачанный файл можно сверить с `SHA256SUMS.txt` из того же выпуска.

## Что стоит знать

- Чтобы вернуть несохранённый текст, smpnote хранит его на вашем компьютере **без шифрования**,
  вместе с историей отмены. Это можно отключить в настройках, тогда сохранённые копии удаляются.
- При сбое теряются не больше чем примерно последние две секунды ввода, в текстах больше
  5 миллионов символов до 15 секунд.
- В редакторе Tab вставляет отступ. Чтобы выйти из редактора с клавиатуры, нажмите Escape, затем
  Tab. F10 открывает меню.
- Если на Linux окно пустое или мерцает, выберите в настройках «Отрисовка: Надёжная». С драйвером
  NVIDIA так и есть по умолчанию.
- smpnote не использует сеть.
- Переменная `SMPNOTE_DATA_DIR` задаёт папку для настроек и сессии, например для переносной версии.

## Горячие клавиши

На macOS вместо Ctrl используется Cmd. Всё это можно изменить в настройках.

| Клавиши | Действие |
|---|---|
| Ctrl+N, Ctrl+O, Ctrl+S | Создать, открыть, сохранить |
| Ctrl+Alt+S, Ctrl+Shift+S | Сохранить как, сохранить все |
| Ctrl+W, Ctrl+Shift+T | Закрыть вкладку, вернуть закрытую |
| Ctrl+F, Ctrl+H, F3 | Найти, заменить, найти далее |
| Ctrl+Shift+F, Ctrl+Alt+F | Найти в файлах, найти во всех вкладках |
| Ctrl+G | Перейти к строке |
| Ctrl+D, Alt+↑, Alt+↓ | Дублировать строку, переместить строку |
| Ctrl+Shift+D | Выделить следующее вхождение |
| Alt+C | Редактор столбца |
| Ctrl+F2, F2 | Поставить закладку, следующая закладка |
| Ctrl+\\, F8 | Разделить окно, перейти в другую область |
| Ctrl+, | Настройки |

## Разработка

Нужны Node.js 22, pnpm, Rust и
[системные пакеты для Tauri](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm tauri dev     # запуск с обновлением на лету
pnpm check         # форматирование, линтеры, типы и модульные тесты
pnpm tauri build   # установщики для вашей системы
pnpm test:e2e      # сквозные тесты релизной сборки, нужен tauri-driver
```

Интерфейс написан на Svelte 5 и TypeScript вокруг CodeMirror 6. Файлами, кодировками, сессией и
поиском по папкам занимается Rust. Чтобы добавить язык интерфейса, скопируйте
`src/lib/i18n/locales/en.json` и переведите его.

Документы проекта: [требования](PRD.ru.md), [план](TASKS.ru.md),
[проверки перед выпуском](docs/release-checklist.ru.md).

## Лицензия

[MIT](LICENSE)
