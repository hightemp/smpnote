import { dictionaries } from '../i18n/dictionaries';
import { themeChoices, type ThemeChoice } from '../theme/theme';

export interface SettingValues {
  theme: ThemeChoice;
  /** `system` or the id of a dictionary. */
  language: string;
  systemTitleBar: boolean;
  wrap: boolean;
  invisibles: boolean;
  minimap: boolean;
  /** Font size of the editor in pixels. */
  fontSize: number;
  /** Font of the editor; empty for the standard one. */
  fontFamily: string;
  tabSize: number;
  indentWithTabs: boolean;
  /** Bring back tabs and unsaved text at the next start. */
  restoreSession: boolean;
  /** Reload files changed by other programs without asking, unless there is unsaved text. */
  autoReload: boolean;
  /** How to draw on Linux; read by the backend at the next start. */
  graphics: GraphicsChoice;
  /** Paths of files used lately, newest first. */
  recent: string[];
  /** Shortcuts chosen by the user by command id; null for none. */
  shortcuts: Record<string, string | null>;
}

export const GRAPHICS = ['auto', 'fast', 'safe'] as const;
export type GraphicsChoice = (typeof GRAPHICS)[number];
export const TAB_SIZES = [2, 3, 4, 8];
const MAX_RECENT = 20;
export const FONT_SIZE = { min: 6, standard: 14, max: 72 };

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
      wrap: raw.wrap === true,
      invisibles: raw.invisibles === true,
      minimap: raw.minimap === true,
      fontSize:
        typeof raw.fontSize === 'number' &&
        raw.fontSize >= FONT_SIZE.min &&
        raw.fontSize <= FONT_SIZE.max
          ? raw.fontSize
          : FONT_SIZE.standard,
      fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : '',
      tabSize: TAB_SIZES.find((size) => size === raw.tabSize) ?? 4,
      indentWithTabs: raw.indentWithTabs === true,
      restoreSession: raw.restoreSession !== false,
      autoReload: raw.autoReload === true,
      graphics: GRAPHICS.find((choice) => choice === raw.graphics) ?? 'auto',
      recent: Array.isArray(raw.recent)
        ? raw.recent.filter((path) => typeof path === 'string')
        : [],
      shortcuts: Object.fromEntries(
        Object.entries(raw.shortcuts ?? {}).filter(
          (entry): entry is [string, string | null] =>
            entry[1] === null || typeof entry[1] === 'string',
        ),
      ),
    };
  }

  set<Key extends keyof SettingValues>(key: Key, value: SettingValues[Key]) {
    this.values = { ...this.values, [key]: value };
    // Settings of newer versions are kept as they are.
    this.raw = { ...this.raw, ...this.values };
    this.save(this.raw);
  }

  addRecent(path: string) {
    const others = this.values.recent.filter((other) => other !== path);
    this.set('recent', [path, ...others].slice(0, MAX_RECENT));
  }
}
