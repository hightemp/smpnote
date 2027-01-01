import { invoke } from '@tauri-apps/api/core';
import type { DiskState, FileFormat, Fingerprint } from '../files';

export interface SessionTab {
  id: string;
  path: string | null;
  untitledNumber: number | null;
  /** Revision of the stored unsaved text; null when the tab matches its file. */
  backup: number | null;
  /** Revision of the stored undo history. */
  history: number | null;
  format: FileFormat;
  /** Format of the file itself. */
  savedFormat: FileFormat;
  fingerprint: Fingerprint | null;
  selection: unknown;
  /** Offset of the first visible line. */
  top: number;
  /** Properties that only the interface understands. */
  view: unknown;
}

export interface SessionManifest {
  version: 1;
  active: string | null;
  tabs: SessionTab[];
}

export interface RestoredTab {
  id: string;
  path: string | null;
  untitledNumber: number | null;
  text: string;
  dirty: boolean;
  /** Content of the file, when `dirty` and known. */
  savedText: string | null;
  savedFormat: FileFormat | null;
  disk: DiskState;
  format: FileFormat | null;
  fingerprint: Fingerprint | null;
  readOnly: boolean;
  mixedEol: boolean;
  history: string | null;
  selection: unknown;
  top: number;
  view: unknown;
}

export interface RestoredSession {
  active: string | null;
  tabs: RestoredTab[];
  /** Files without unsaved changes that can no longer be opened. */
  lost: string[];
  recovered: boolean;
  revision: number;
}

export interface SessionBackend {
  writeTab(
    id: string,
    revision: number,
    text: string,
    keepText: boolean,
    history: string | null,
  ): Promise<void>;
  commit(session: SessionManifest): Promise<void>;
}

export const sessionBackend: SessionBackend = {
  writeTab: (id, revision, text, keepText, history) =>
    invoke('write_session_tab', { id, revision, text, keepText, history }),
  commit: (session) => invoke('commit_session', { session }),
};

export const loadSession = (): Promise<RestoredSession> => invoke('load_session');
