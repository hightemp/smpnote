import classic from './themes/classic.json';
import contrast from './themes/contrast.json';
import dark from './themes/dark.json';
import light from './themes/light.json';

export interface Theme {
  type: string;
  colors: typeof light.colors;
  syntax: typeof light.syntax;
}

export const themes = { light, dark, contrast, classic } satisfies Record<string, Theme>;
export type ThemeChoice = 'system' | keyof typeof themes;
export const themeChoices = [
  'system',
  'light',
  'dark',
  'contrast',
  'classic',
] as const satisfies ThemeChoice[];

/** Dispatched on `window` after the colors changed, for things that are not styled with CSS. */
export const THEME_CHANGED = 'themechanged';

/** Publishes the colors as CSS variables: `textMuted` becomes `--text-muted`. */
export function applyTheme(theme: Theme) {
  const { style } = document.documentElement;
  style.colorScheme = theme.type;
  for (const [name, color] of Object.entries(theme.colors)) {
    style.setProperty(`--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, color);
  }
  for (const [name, color] of Object.entries(theme.syntax)) {
    style.setProperty(`--syntax-${name}`, color);
  }
  window.dispatchEvent(new Event(THEME_CHANGED));
}

/** Applies the chosen theme, tracking the system for `system`. Returns a function that stops. */
export function followTheme(
  choice: ThemeChoice,
  query = window.matchMedia('(prefers-color-scheme: dark)'),
): () => void {
  if (choice !== 'system') {
    applyTheme(themes[choice]);
    return () => {};
  }
  const apply = () => applyTheme(query.matches ? themes.dark : themes.light);
  apply();
  query.addEventListener('change', apply);
  return () => query.removeEventListener('change', apply);
}
