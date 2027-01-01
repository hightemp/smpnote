import { expect, it, vi } from 'vitest';
import { Settings } from './settings.svelte';

it('uses defaults for missing and invalid values', () => {
  const settings = new Settings(
    { theme: 'neon', language: 5, systemTitleBar: 'yes', fontSize: 900 },
    vi.fn(),
  );
  expect(settings.values).toMatchObject({
    theme: 'system',
    language: 'system',
    systemTitleBar: false,
    fontSize: 14,
  });
});

it('stores every change and keeps values it does not know', () => {
  const save = vi.fn();
  const settings = new Settings({ theme: 'dark', future: 1 }, save);
  settings.set('language', 'ru');
  expect(settings.values.language).toBe('ru');
  expect(save.mock.lastCall![0]).toMatchObject({
    theme: 'dark',
    language: 'ru',
    systemTitleBar: false,
    future: 1,
  });
});
