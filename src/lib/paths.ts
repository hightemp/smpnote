const isWindows = (path: string) => /^([a-z]:|\\\\)/i.test(path);

function lastSeparator(path: string): number {
  return isWindows(path)
    ? Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
    : path.lastIndexOf('/');
}

export const fileName = (path: string): string => path.slice(lastSeparator(path) + 1) || path;

/** The folder of a file, with a separator at the end only for the root of a drive. */
export function folderOf(path: string): string {
  const end = lastSeparator(path);
  const folder = path.slice(0, end);
  return folder === '' || /^[a-z]:$/i.test(folder) ? path.slice(0, end + 1) : folder;
}

export function joinPath(folder: string, name: string): string {
  const separator = isWindows(folder) ? '\\' : '/';
  return folder.endsWith(separator) ? folder + name : folder + separator + name;
}
