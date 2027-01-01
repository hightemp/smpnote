import { afterEach, describe, expect, it } from 'vitest';
import { createTranslator, i18n, languages, t } from './i18n.svelte';
import { dictionaries } from './dictionaries';

afterEach(() => i18n.use('en'));

const placeholders = (value: unknown) =>
  [...new Set(JSON.stringify(value).match(/\{\w+\}/g) ?? [])].sort();

describe('dictionaries', () => {
  const english = dictionaries.en!;

  it.each(Object.keys(dictionaries))(
    '%s is complete and uses the same placeholders',
    (language) => {
      const dictionary = dictionaries[language]!;
      expect(Object.keys(dictionary).sort()).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english)) {
        expect(placeholders(dictionary[key]), key).toEqual(placeholders(english[key]));
      }
    },
  );

  it.each(Object.keys(dictionaries))('%s has every plural form it needs', (language) => {
    const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions();
    for (const [key, value] of Object.entries(dictionaries[language]!)) {
      if (typeof value === 'object') {
        expect(Object.keys(value).sort(), key).toEqual([...pluralCategories].sort());
      }
    }
  });
});

describe('translator', () => {
  const translate = createTranslator('ru', {
    en: {
      hello: 'Hello, {name}',
      only: 'English',
      n: { one: '{count} file', other: '{count} files' },
    },
    ru: {
      hello: 'Привет, {name}',
      n: {
        one: '{count} файл',
        few: '{count} файла',
        many: '{count} файлов',
        other: '{count} файла',
      },
    },
  });

  it('fills placeholders', () => {
    expect(translate('hello', { name: 'мир' })).toBe('Привет, мир');
  });
  it('falls back to English', () => {
    expect(translate('only')).toBe('English');
  });
  it('chooses plural forms', () => {
    const forms = [1, 3, 5, 21].map((count) => translate('n', { count }));
    expect(forms).toEqual(['1 файл', '3 файла', '5 файлов', '21 файл']);
  });
});

it('switches the language of the interface', () => {
  expect(t('file.save')).toBe('Save');
  i18n.use('ru');
  expect(t('file.save')).toBe('Сохранить');
  expect(document.documentElement.lang).toBe('ru');
});

it('follows the system language and falls back to English', () => {
  i18n.use('system', ['ru-RU', 'en']);
  expect(i18n.language).toBe('ru');
  i18n.use('system', ['xx']);
  expect(i18n.language).toBe('en');
});

it('lists languages by their own names', () => {
  expect(languages).toEqual(
    expect.arrayContaining([
      { id: 'en', name: 'English' },
      { id: 'ru', name: 'Русский' },
    ]),
  );
});
