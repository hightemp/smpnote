import { dictionaries, type Dictionary, type MessageKey } from './dictionaries';

const FALLBACK = 'en';
export type Parameters = Record<string, string | number>;

export const languages = Object.entries(dictionaries).map(([id, dictionary]) => ({
  id,
  name: String(dictionary.$language),
}));

export function createTranslator(language: string, all: Record<string, Dictionary>) {
  return (key: string, parameters: Parameters = {}): string => {
    const own = all[language]?.[key];
    const message = own ?? all[FALLBACK]?.[key] ?? key;
    let text: string;
    if (typeof message === 'string') text = message;
    else {
      const rules = new Intl.PluralRules(own === undefined ? FALLBACK : language);
      text = message[rules.select(Number(parameters.count))] ?? message.other ?? key;
    }
    return text.replace(/\{(\w+)\}/g, (match, name: string) => String(parameters[name] ?? match));
  };
}

class I18n {
  language = $state(FALLBACK);
  readonly translate = $derived(createTranslator(this.language, dictionaries));

  /** Selects a language, or the best available one for `system`. */
  use(choice: string, preferred: readonly string[] = navigator.languages) {
    const candidates = choice === 'system' ? preferred.map((tag) => tag.split('-')[0]!) : [choice];
    this.language = candidates.find((id) => id in dictionaries) ?? FALLBACK;
    document.documentElement.lang = this.language;
  }
}

export const i18n = new I18n();

/** Translates a message. Inside components and effects it follows language changes. */
export function t(key: MessageKey, parameters?: Parameters): string {
  return i18n.translate(key, parameters);
}
