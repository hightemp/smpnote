import { describe, expect, it, vi } from 'vitest';
import { applyTheme, followTheme, themes, type Theme } from './theme';

const list = Object.entries(themes);

/** WCAG contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const luminance = (color: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(color.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

describe.each(list)('theme %s', (_, theme: Theme) => {
  it('defines the same colors as the others', () => {
    expect(Object.keys(theme.colors).sort()).toEqual(Object.keys(themes.light.colors).sort());
    for (const color of Object.values(theme.colors))
      expect(color).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
  });

  it.each([
    ['text', 'surface'],
    ['text', 'chrome'],
    ['textMuted', 'chrome'],
    ['textMuted', 'surface'],
    ['text', 'menu'],
    ['textMuted', 'menu'],
    ['text', 'hover'],
    ['accentText', 'accent'],
    ['text', 'selection'],
    ['editorText', 'editor'],
    ['lineNumber', 'gutter'],
    ['editorText', 'activeLine'],
    ['editorText', 'match'],
    ['editorText', 'wordMatch'],
    ['editorText', 'selection'],
    ['editorText', 'mark1'],
    ['editorText', 'mark2'],
    ['editorText', 'mark3'],
    ['editorText', 'mark4'],
    ['editorText', 'mark5'],
  ] as const)('%s is readable on %s', (text, background) => {
    expect(contrast(theme.colors[text], theme.colors[background])).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each(list)('syntax colors of theme %s', (_, theme: Theme) => {
  it.each(Object.entries(theme.syntax))('%s is readable', (_, color) => {
    expect(contrast(color, theme.colors.editor)).toBeGreaterThanOrEqual(4.5);
  });
  it('covers the same kinds of tokens as the others', () => {
    expect(Object.keys(theme.syntax).sort()).toEqual(Object.keys(themes.light.syntax).sort());
  });
});

it('offers a theme with very high contrast', () => {
  const { colors, syntax } = themes.contrast;
  for (const color of [
    colors.text,
    colors.editorText,
    colors.lineNumber,
    ...Object.values(syntax),
  ]) {
    expect(contrast(color, colors.editor), color).toBeGreaterThanOrEqual(7);
  }
});

it('turns colors into CSS variables', () => {
  applyTheme(themes.dark);
  const { style } = document.documentElement;
  expect(style.getPropertyValue('--text')).toBe(themes.dark.colors.text);
  expect(style.getPropertyValue('--text-muted')).toBe(themes.dark.colors.textMuted);
  expect(style.colorScheme).toBe('dark');
});

it('follows the system when asked to', () => {
  let listener = () => {};
  const query = {
    matches: false,
    addEventListener: (_: string, l: () => void) => (listener = l),
    removeEventListener: vi.fn(),
  };
  const scheme = () => document.documentElement.style.colorScheme;
  const stop = followTheme('system', query as unknown as MediaQueryList);
  expect(scheme()).toBe('light');
  query.matches = true;
  listener();
  expect(scheme()).toBe('dark');
  stop();
  expect(query.removeEventListener).toHaveBeenCalled();
  followTheme('light', query as unknown as MediaQueryList);
  expect(scheme()).toBe('light');
});
