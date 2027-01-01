import { invoke } from '@tauri-apps/api/core';

export type Eol = 'lf' | 'crlf' | 'cr';
export type DiskState = 'unchanged' | 'changed' | 'missing';

export interface FileFormat {
  /** WHATWG encoding name, for example `windows-1251`. */
  encoding: string;
  bom: boolean;
  eol: Eol;
}

/** Opaque token from the backend: store it and pass it back. */
export type Fingerprint = { readonly __brand: 'Fingerprint' };

export interface OpenedFile {
  /** Line breaks are always `\n`; the original style is in `format.eol`. */
  text: string;
  format: FileFormat;
  mixedEol: boolean;
  readOnly: boolean;
  fingerprint: Fingerprint;
}

export type FileErrorDetails =
  | {
      kind: 'notFound' | 'permissionDenied' | 'isDirectory' | 'changedOnDisk' | 'unknownEncoding';
    }
  // Raised by the frontend itself.
  | { kind: 'readOnly' | 'alreadyOpen' | 'following' }
  | { kind: 'tooLarge'; size: number }
  | { kind: 'unmappable'; character: string; line: number }
  | { kind: 'io'; message: string };

export class FileError extends Error {
  constructor(readonly details: FileErrorDetails) {
    super(details.kind);
    this.name = 'FileError';
  }
}

async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const typed = typeof error === 'object' && error !== null && 'kind' in error;
    throw new FileError(
      typed ? (error as FileErrorDetails) : { kind: 'io', message: String(error) },
    );
  }
}

/**
 * Reads a file, detecting its encoding unless one is given. Fails with `tooLarge` for huge files
 * unless `allowLarge` is set.
 */
export function openFile(
  path: string,
  encoding: string | null = null,
  allowLarge = false,
): Promise<OpenedFile> {
  return call('open_file', { path, encoding, allowLarge });
}

/** Saves a file. With `expected`, fails with `changedOnDisk` instead of overwriting foreign edits. */
export function saveFile(
  path: string,
  text: string,
  format: FileFormat,
  expected: Fingerprint | null = null,
): Promise<Fingerprint> {
  return call('save_file', { path, text, format, expected });
}

export interface FileCheck {
  state: DiskState;
  /** Differs from the known one after the file changed or was merely touched. */
  fingerprint: Fingerprint | null;
}

/** Looks for changes made by other programs. The answers come in the order of the questions. */
export function checkFiles(
  files: { path: string; fingerprint: Fingerprint }[],
): Promise<FileCheck[]> {
  return call('check_files', { files });
}

/** Opaque token that tells where reading of a growing file stopped. */
export type TailPosition = { readonly __brand: 'TailPosition' };

export interface Appended {
  text: string;
  position: TailPosition;
  /** The file was truncated or replaced: `text` is its whole content. */
  restarted: boolean;
}

/** Reads what was appended to a file since `position`, or all of it without one. */
export function readTail(
  path: string,
  encoding: string,
  position: TailPosition | null,
): Promise<Appended> {
  return call('read_tail', { path, encoding, position });
}
