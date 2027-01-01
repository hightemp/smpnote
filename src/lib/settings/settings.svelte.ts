import { dictionaries } from '../i18n/dictionaries';
import { themeChoices, type ThemeChoice } from '../theme/theme';

export interface SettingValues {
  theme: ThemeChoice;
  /** `system` or the id of a dictionary. */
  language: string;
  systemTitleBar: boolean;
}

type Raw = Record<string, unknown>;

/** User preferences. Every change is stored at once. */
export class Settings {
  values: SettingValues = $state.raw()!;

  constructor(
    private raw: Raw,
    private readonly save: (settings: Raw) => void,
  ) {
    this.values = {
      theme: themeChoices.find((choice) => choice === raw.theme) ?? 'system',
      language:
        typeof raw.language === 'string' && raw.language in dictionaries ? raw.language : 'system',
      systemTitleBar: raw.systemTitleBar === true,
    };
  }

  set<Key extends keyof SettingValues>(key: Key, value: SettingValues[Key]) {
    this.values = { ...this.values, [key]: value };
    // Settings of newer versions are kept as they are.
    this.raw = { ...this.raw, ...this.values };
    this.save(this.raw);
  }
}
