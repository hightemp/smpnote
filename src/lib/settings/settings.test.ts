import { expect, it, vi } from 'vitest';
import { Settings } from './settings.svelte';

it('uses defaults for missing and invalid values', () => {
  const settings = new Settings({ theme: 'neon', language: 5, systemTitleBar: 'yes' }, vi.fn());
  expect(settings.values).toEqual({ theme: 'system', language: 'system', systemTitleBar: false });
});

it('stores every change and keeps values it does not know', () => {
  const save = vi.fn();
  const settings = new Settings({ theme: 'dark', future: 1 }, save);
  settings.set('language', 'ru');
  expect(settings.values.language).toBe('ru');
  expect(save).toHaveBeenCalledWith({
    theme: 'dark',
    language: 'ru',
    systemTitleBar: false,
    future: 1,
  });
});
