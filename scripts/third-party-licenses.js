// Collects the licenses of everything that ends up in the program. Usage:
//   node scripts/third-party-licenses.js THIRD-PARTY-LICENSES.txt
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const run = (command, args) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    shell: process.platform === 'win32',
  });

function licenseTexts(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => /^(licen[cs]e|copying|notice|unlicense)/i.test(name))
    .sort()
    .flatMap((name) => {
      try {
        return [readFileSync(join(directory, name), 'utf8').trim()];
      } catch {
        return []; // A folder with license files.
      }
    });
}

const packages = [];
for (const [license, list] of Object.entries(
  JSON.parse(run('pnpm', ['licenses', 'list', '--prod', '--json'])),
)) {
  for (const { name, versions, paths } of list) {
    packages.push({ name, version: versions.join(', '), license, texts: licenseTexts(paths[0]) });
  }
}
const metadata = JSON.parse(
  run('cargo', [
    'metadata',
    '--format-version=1',
    '--locked',
    '--manifest-path=src-tauri/Cargo.toml',
  ]),
);
for (const { name, version, license, manifest_path, source } of metadata.packages) {
  if (source === null) continue;
  const texts = licenseTexts(dirname(manifest_path));
  packages.push({ name, version, license: license ?? 'see text', texts });
}

// Many packages share the same text, which is then printed once.
const byText = new Map();
const withoutText = [];
for (const { name, version, license, texts } of packages) {
  const title = `${name} ${version} (${license})`;
  if (texts.length === 0) withoutText.push(title);
  for (const text of texts) byText.set(text, [...(byText.get(text) ?? []), title]);
}
const line = '='.repeat(80);
const sections = [...byText].map(([text, titles]) => `${line}\n${titles.join('\n')}\n\n${text}\n`);
if (withoutText.length > 0) {
  sections.push(
    `${line}\nPackages that name their license without including its text:\n\n${withoutText.join('\n')}\n`,
  );
}
writeFileSync(
  process.argv[2],
  [
    'smpnote contains the following third-party software, all of it unmodified.',
    'Sources: https://crates.io and https://www.npmjs.com under the given names and versions.\n',
    ...sections,
  ].join('\n'),
);
console.log(`${packages.length} packages, ${withoutText.length} without a license text`);
