import { Channel, invoke } from '@tauri-apps/api/core';
import type { ResultLine } from './search.svelte';

export interface FileSearchRequest {
  folder: string;
  /** Comma separated patterns such as `*.ts, !*.test.ts`; empty for all files. */
  mask: string;
  search: string;
  regexp: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  /** Also search hidden files and those excluded by `.gitignore`. */
  allFiles: boolean;
}

export interface FileMatches {
  path: string;
  count: number;
  lines: ResultLine[];
}

/** Calls `found` for each file with matches; resolves when all files were searched. */
export type SearchFiles = (
  request: FileSearchRequest,
  found: (matches: FileMatches) => void,
) => Promise<{ files: number; complete: boolean }>;

export interface FileSearch {
  search: SearchFiles;
  cancel(): Promise<void>;
}

export const fileSearch: FileSearch = {
  search: (request, found) => {
    const channel = new Channel<FileMatches>();
    channel.onmessage = found;
    return invoke('search_files', { request, found: channel });
  },
  cancel: () => invoke('cancel_search'),
};
