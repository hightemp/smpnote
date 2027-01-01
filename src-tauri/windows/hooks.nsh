; Offers the program under "Open with" for text files. The file associations of Tauri are not used,
; because they would make it the default program for these types.

!define PROGID "smpnote.text"

!macro SMPNOTE_ADD EXT
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
!macroend

!macro SMPNOTE_REMOVE EXT
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
!macroend

!macro SMPNOTE_TYPES ACTION
  !insertmacro ${ACTION} "txt"
  !insertmacro ${ACTION} "text"
  !insertmacro ${ACTION} "log"
  !insertmacro ${ACTION} "md"
  !insertmacro ${ACTION} "markdown"
  !insertmacro ${ACTION} "ini"
  !insertmacro ${ACTION} "cfg"
  !insertmacro ${ACTION} "conf"
  !insertmacro ${ACTION} "properties"
  !insertmacro ${ACTION} "env"
  !insertmacro ${ACTION} "json"
  !insertmacro ${ACTION} "yaml"
  !insertmacro ${ACTION} "yml"
  !insertmacro ${ACTION} "toml"
  !insertmacro ${ACTION} "xml"
  !insertmacro ${ACTION} "csv"
  !insertmacro ${ACTION} "tsv"
  !insertmacro ${ACTION} "css"
  !insertmacro ${ACTION} "js"
  !insertmacro ${ACTION} "mjs"
  !insertmacro ${ACTION} "cjs"
  !insertmacro ${ACTION} "ts"
  !insertmacro ${ACTION} "tsx"
  !insertmacro ${ACTION} "jsx"
  !insertmacro ${ACTION} "py"
  !insertmacro ${ACTION} "rs"
  !insertmacro ${ACTION} "c"
  !insertmacro ${ACTION} "h"
  !insertmacro ${ACTION} "cpp"
  !insertmacro ${ACTION} "hpp"
  !insertmacro ${ACTION} "cs"
  !insertmacro ${ACTION} "java"
  !insertmacro ${ACTION} "go"
  !insertmacro ${ACTION} "php"
  !insertmacro ${ACTION} "rb"
  !insertmacro ${ACTION} "sh"
  !insertmacro ${ACTION} "sql"
  !insertmacro ${ACTION} "lua"
  !insertmacro ${ACTION} "diff"
  !insertmacro ${ACTION} "patch"
!macroend

!macro SMPNOTE_COMMAND KEY
  WriteRegStr SHCTX "Software\Classes\${KEY}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro SMPNOTE_REFRESH
  ; SHCNE_ASSOCCHANGED: lets Explorer notice the change at once.
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\${PROGID}" "" "Text document"
  WriteRegStr SHCTX "Software\Classes\${PROGID}\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  !insertmacro SMPNOTE_COMMAND "${PROGID}"
  !insertmacro SMPNOTE_COMMAND "Applications\${MAINBINARYNAME}.exe"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "${PRODUCTNAME}"
  !insertmacro SMPNOTE_TYPES SMPNOTE_ADD
  !insertmacro SMPNOTE_REFRESH
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro SMPNOTE_TYPES SMPNOTE_REMOVE
  DeleteRegKey SHCTX "Software\Classes\${PROGID}"
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  !insertmacro SMPNOTE_REFRESH
!macroend
