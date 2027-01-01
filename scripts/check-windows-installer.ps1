# Installs and removes the program and checks what that does to file types.
$ErrorActionPreference = 'Stop'
$entry = 'HKCU:\Software\Classes\Applications\smpnote.exe'
$extensions = 'txt', 'md', 'json', 'rs', 'toml', 'log'

Add-Type -Namespace Shell -Name Assoc -MemberDefinition @'
[DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
public static extern int AssocQueryString(int flags, int what, string extension, string verb,
  System.Text.StringBuilder result, ref int length);
'@

# Asks Windows itself which program opens a type. The registry alone does not tell, because Windows
# also picks programs on its own.
function Get-Programs {
  $extensions | ForEach-Object {
    $length = 1024
    $result = [System.Text.StringBuilder]::new($length)
    # PowerShell would turn a plain $null into an empty string, for which nothing is found.
    $verb = [NullString]::Value
    $code = [Shell.Assoc]::AssocQueryString(0, 2, ".$_", $verb, $result, [ref]$length)
    if ($code -ne 0) { throw "Windows does not tell what opens .$_ ($code)" }
    ".$_ -> $result"
  }
}
function Assert($condition, $message) {
  if (-not $condition) { throw $message }
  Write-Host "ok: $message"
}

$before = Get-Programs
$installer = Get-Item src-tauri/target/release/bundle/nsis/*.exe
Start-Process $installer '/S' -Wait
Start-Sleep 2

$command = (Get-Item "$entry\shell\open\command").GetValue('')
Assert ($command -match '^"(.+)" "%1"$') 'the command is registered'
$program = $Matches[1]
Assert (Test-Path $program) 'the command points to the installed program'
$offered = (Get-Item "$entry\SupportedTypes").GetValueNames()
foreach ($extension in $extensions) {
  Assert ($offered -contains ".$extension") "offered for .$extension"
}
$after = Get-Programs
$after | Write-Host
Assert (-not (Compare-Object $before $after)) 'every type is opened by the same program as before'

Start-Process "$(Split-Path $program)\uninstall.exe" '/S' -Wait
# The uninstaller continues in a copy of itself.
foreach ($attempt in 1..30) {
  if (-not (Test-Path $entry)) { break }
  Start-Sleep 1
}
Assert (-not (Test-Path $entry)) 'the registration is gone after removal'
