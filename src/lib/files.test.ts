import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, expect, it } from 'vitest';
import { FileError, openFile, saveFile, type FileFormat } from './files';

afterEach(clearMocks);

const format: FileFormat = { encoding: 'UTF-8', bom: false, eol: 'lf' };

it('passes arguments to the backend', async () => {
  const calls: unknown[] = [];
  mockIPC((command, args) => {
    calls.push([command, args]);
  });
  await openFile('/a', 'KOI8-R');
  await openFile('/a');
  await saveFile('/a', 'text', format);
  expect(calls).toEqual([
    ['open_file', { path: '/a', encoding: 'KOI8-R', allowLarge: false }],
    ['open_file', { path: '/a', encoding: null, allowLarge: false }],
    ['save_file', { path: '/a', text: 'text', format, expected: null }],
  ]);
});

it('turns backend errors into typed exceptions', async () => {
  mockIPC(() => {
    throw { kind: 'unmappable', character: '€', line: 2 };
  });
  const error = await saveFile('/a', '€', format).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(FileError);
  expect((error as FileError).details).toEqual({ kind: 'unmappable', character: '€', line: 2 });
});

it('wraps unexpected failures as I/O errors', async () => {
  mockIPC(() => {
    throw 'command not found';
  });
  const error = await openFile('/a').catch((e: unknown) => e);
  expect((error as FileError).details).toEqual({ kind: 'io', message: 'command not found' });
});
