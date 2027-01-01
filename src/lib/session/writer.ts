import type { Text } from '@codemirror/state';
import { serializeHistory } from '../editor/state';
import type { Document } from '../workspace/document.svelte';
import type { Workspace } from '../workspace/workspace.svelte';
import type { SessionBackend, SessionManifest, SessionTab } from './backend';

interface Stored {
  text: Text;
  dirty: boolean;
  backup: number | null;
  history: number | null;
}

/** Stores the workspace, sending only what changed since the last successful save. */
export class SessionWriter {
  /** What the last manifest refers to. Content of other tabs is deleted by the backend. */
  private stored = new Map<Document, Stored>();
  private lastManifest = '';

  constructor(
    private readonly workspace: Workspace,
    private readonly backend: SessionBackend,
    /** The highest revision already in use. */
    private revision: number,
  ) {}

  async save(): Promise<void> {
    // Everything is captured before the first await, so typing meanwhile cannot mix versions.
    const active = this.workspace.active.id;
    const snapshots = this.workspace.documents.map((document) => ({
      document,
      state: document.state,
      dirty: document.dirty,
      tab: {
        id: document.id,
        path: document.path,
        untitledNumber: document.untitledNumber,
        format: document.format,
        savedFormat: document.savedFormat,
        fingerprint: document.fingerprint,
        selection: document.state.selection.toJSON() as unknown,
        top: document.top,
        view: document.viewProperties as unknown,
      },
    }));

    const open = new Set(snapshots.map(({ document }) => document));
    for (const document of this.stored.keys()) {
      if (!open.has(document)) this.stored.delete(document);
    }

    const tabs: SessionTab[] = [];
    for (const { document, state, dirty, tab } of snapshots) {
      let stored = this.stored.get(document);
      if (stored?.text !== state.doc || stored.dirty !== dirty) {
        const history = serializeHistory(state);
        stored = { text: state.doc, dirty, backup: null, history: null };
        if (dirty || history !== null) {
          const revision = ++this.revision;
          await this.backend.writeTab(tab.id, revision, state.doc.toString(), dirty, history);
          if (dirty) stored.backup = revision;
          if (history !== null) stored.history = revision;
        }
        this.stored.set(document, stored);
      }
      tabs.push({ ...tab, backup: stored.backup, history: stored.history });
    }

    const manifest: SessionManifest = { version: 1, active, tabs };
    const serialized = JSON.stringify(manifest);
    if (serialized === this.lastManifest) return;
    await this.backend.commit(manifest);
    this.lastManifest = serialized;
  }

  /** Deletes everything that was stored. */
  async clear(): Promise<void> {
    const empty: SessionManifest = { version: 1, active: null, tabs: [] };
    const serialized = JSON.stringify(empty);
    if (serialized === this.lastManifest) return;
    this.stored.clear();
    // The backend keeps what the previous manifest refers to, so that one has to go as well.
    await this.backend.commit(empty);
    await this.backend.commit(empty);
    this.lastManifest = serialized;
  }
}
