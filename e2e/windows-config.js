// Prints the Tauri configuration for the Windows test binary: the real one plus a debugging port,
// which WebView2 does not accept from the WebDriver through the environment on CI.
import { readFileSync, writeFileSync } from 'node:fs';

const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const additionalBrowserArgs =
  '--remote-debugging-port=0 --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection';
const windows = config.app.windows.map((window) => ({ ...window, additionalBrowserArgs }));
writeFileSync(process.argv[2], JSON.stringify({ app: { windows } }));
