# Installs and removes the program and checks what that does to file types.
$ErrorActionPreference = 'Stop'
$classes = 'HKCU:\Software\Classes'

function Get-Default($key) { (Get-Item $key -ErrorAction Ignore)?.GetValue('') }
function Test-Offered($extension) {
  $names = (Get-Item "$classes\.$extension\OpenWithProgids" -ErrorAction Ignore)?.GetValueNames()
  return $names -contains 'smpnote.text'
}
function Assert($condition, $message) {
  if (-not $condition) { throw $message }
  Write-Host "ok: $message"
}

$extensions = 'txt', 'md', 'json', 'rs'
$before = $extensions | ForEach-Object { "$(Get-Default "$classes\.$_")" }

$installer = Get-Item src-tauri/target/release/bundle/nsis/*.exe
Start-Process $installer '/S' -Wait
$command = Get-Default "$classes\smpnote.text\shell\open\command"
Assert ($command -match '^"(.+)" "%1"$') 'the command is registered'
Assert (Test-Path $Matches[1]) 'the command points to the installed program'
foreach ($extension in $extensions) { Assert (Test-Offered $extension) "offered for .$extension" }
$after = $extensions | ForEach-Object { "$(Get-Default "$classes\.$_")" }
Assert (-not (Compare-Object $before $after)) 'no default program has changed'

$directory = Split-Path $Matches[1]
Start-Process "$directory\uninstall.exe" '/S' -Wait
# The uninstaller continues in a copy of itself.
foreach ($attempt in 1..30) {
  if (-not (Test-Path "$classes\smpnote.text")) { break }
  Start-Sleep 1
}
Assert (-not (Test-Path "$classes\smpnote.text")) 'the registration is gone after removal'
Assert (-not (Test-Path "$classes\Applications\smpnote.exe")) 'the application entry is gone'
foreach ($extension in $extensions) { Assert (-not (Test-Offered $extension)) "no longer offered for .$extension" }
