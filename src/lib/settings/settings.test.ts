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

it('remembers recent files, newest first and without repetitions', () => {
  const settings = new Settings({ recent: ['/a', 5] }, vi.fn());
  settings.addRecent('/b');
  settings.addRecent('/a');
  expect(settings.values.recent).toEqual(['/a', '/b']);
  for (let i = 0; i < 50; i++) settings.addRecent(`/${i}`);
  expect(settings.values.recent).toHaveLength(20);
});

it('drops invalid shortcuts', () => {
  const settings = new Settings(
    { shortcuts: { 'file.new': 'Mod+M', 'file.open': null, x: 5 } },
    vi.fn(),
  );
  expect(settings.values.shortcuts).toEqual({ 'file.new': 'Mod+M', 'file.open': null });
});

it('accepts only known ways of drawing', () => {
  expect(new Settings({}, vi.fn()).values.graphics).toBe('auto');
  expect(new Settings({ graphics: 'safe' }, vi.fn()).values.graphics).toBe('safe');
  expect(new Settings({ graphics: 'warp' }, vi.fn()).values.graphics).toBe('auto');
});
