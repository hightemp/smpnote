; Offers the program under "Open with" for text files. Two more obvious ways are avoided on purpose:
; the file associations of Tauri make it the default program for all of these types, and the key
; OpenWithProgids does so for types that have no program yet, such as .md on a fresh system.

!define SMPNOTE_KEY "Software\Classes\Applications\${MAINBINARYNAME}.exe"

!macro SMPNOTE_TYPE EXT
  WriteRegStr SHCTX "${SMPNOTE_KEY}\SupportedTypes" ".${EXT}" ""
!macroend

!macro SMPNOTE_REFRESH
  ; SHCNE_ASSOCCHANGED: lets Explorer notice the change at once.
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${SMPNOTE_KEY}" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${SMPNOTE_KEY}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro SMPNOTE_TYPE "txt"
  !insertmacro SMPNOTE_TYPE "text"
  !insertmacro SMPNOTE_TYPE "log"
  !insertmacro SMPNOTE_TYPE "md"
  !insertmacro SMPNOTE_TYPE "markdown"
  !insertmacro SMPNOTE_TYPE "ini"
  !insertmacro SMPNOTE_TYPE "cfg"
  !insertmacro SMPNOTE_TYPE "conf"
  !insertmacro SMPNOTE_TYPE "properties"
  !insertmacro SMPNOTE_TYPE "env"
  !insertmacro SMPNOTE_TYPE "json"
  !insertmacro SMPNOTE_TYPE "yaml"
  !insertmacro SMPNOTE_TYPE "yml"
  !insertmacro SMPNOTE_TYPE "toml"
  !insertmacro SMPNOTE_TYPE "xml"
  !insertmacro SMPNOTE_TYPE "csv"
  !insertmacro SMPNOTE_TYPE "tsv"
  !insertmacro SMPNOTE_TYPE "css"
  !insertmacro SMPNOTE_TYPE "js"
  !insertmacro SMPNOTE_TYPE "mjs"
  !insertmacro SMPNOTE_TYPE "cjs"
  !insertmacro SMPNOTE_TYPE "ts"
  !insertmacro SMPNOTE_TYPE "tsx"
  !insertmacro SMPNOTE_TYPE "jsx"
  !insertmacro SMPNOTE_TYPE "py"
  !insertmacro SMPNOTE_TYPE "rs"
  !insertmacro SMPNOTE_TYPE "c"
  !insertmacro SMPNOTE_TYPE "h"
  !insertmacro SMPNOTE_TYPE "cpp"
  !insertmacro SMPNOTE_TYPE "hpp"
  !insertmacro SMPNOTE_TYPE "cs"
  !insertmacro SMPNOTE_TYPE "java"
  !insertmacro SMPNOTE_TYPE "go"
  !insertmacro SMPNOTE_TYPE "php"
  !insertmacro SMPNOTE_TYPE "rb"
  !insertmacro SMPNOTE_TYPE "sh"
  !insertmacro SMPNOTE_TYPE "sql"
  !insertmacro SMPNOTE_TYPE "lua"
  !insertmacro SMPNOTE_TYPE "diff"
  !insertmacro SMPNOTE_TYPE "patch"
  !insertmacro SMPNOTE_REFRESH
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey SHCTX "${SMPNOTE_KEY}"
  !insertmacro SMPNOTE_REFRESH
!macroend
