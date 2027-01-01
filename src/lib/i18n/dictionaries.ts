import type english from './locales/en.json';

/** Plural forms by CLDR category, chosen by the `count` parameter. */
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>>;
export type Dictionary = Record<string, string | Plural>;
export type MessageKey = Exclude<keyof typeof english, '$language'>;

const files = import.meta.glob<Dictionary>('./locales/*.json', { eager: true, import: 'default' });

/** All dictionaries by language. A new language only needs a new file in `locales`. */
export const dictionaries: Record<string, Dictionary> = Object.fromEntries(
  Object.entries(files).map(([path, dictionary]) => [
    path.replace(/^.*\/|\.json$/g, ''),
    dictionary,
  ]),
);
