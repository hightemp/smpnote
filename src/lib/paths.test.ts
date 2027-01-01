import { expect, it } from 'vitest';
import { fileName, folderOf, joinPath } from './paths';

it.each([
  ['/home/me/a.txt', '/home/me', 'a.txt'],
  ['/a', '/', 'a'],
  ['C:\\dir\\a.txt', 'C:\\dir', 'a.txt'],
  ['C:\\a.txt', 'C:\\', 'a.txt'],
  ['\\\\server\\share\\a', '\\\\server\\share', 'a'],
  ['/dir/with\\backslash', '/dir', 'with\\backslash'],
])('splits %s', (path, folder, name) => {
  expect([folderOf(path), fileName(path)]).toEqual([folder, name]);
  expect(joinPath(folder, name)).toBe(path);
});
