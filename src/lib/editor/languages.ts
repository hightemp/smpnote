import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';

/** Interpreters named in a `#!` line, without version numbers. */
const INTERPRETERS: Record<string, string> = {
  bash: 'Shell',
  sh: 'Shell',
  zsh: 'Shell',
  python: 'Python',
  node: 'JavaScript',
  deno: 'TypeScript',
  perl: 'Perl',
  ruby: 'Ruby',
  php: 'PHP',
  lua: 'Lua',
};

export const languageNames = languages.map(({ name }) => name).sort((a, b) => a.localeCompare(b));

export const findLanguage = (name: string): LanguageDescription | undefined =>
  languages.find((language) => language.name === name);

/** Chooses a language by file name or, for files without an extension, by the first line. */
export function detectLanguage(path: string, firstLine: string): LanguageDescription | undefined {
  const name = path.split(/[\\/]/).pop() ?? '';
  const byName =
    LanguageDescription.matchFilename(languages, name) ??
    LanguageDescription.matchFilename(languages, name.toLowerCase());
  if (byName || name.includes('.')) return byName ?? undefined;
  if (firstLine.startsWith('<?xml')) return findLanguage('XML');
  const interpreter = /^#!\s*(?:\S*\/env\s+(?:-\S+\s+)*)?(?:\S*\/)?([a-z]+)/.exec(firstLine)?.[1];
  return interpreter ? findLanguage(INTERPRETERS[interpreter] ?? '') : undefined;
}
