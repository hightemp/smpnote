import type { readTail, TailPosition } from '../files';
import type { Document } from './document.svelte';
import type { Workspace } from './workspace.svelte';

/** Shows new lines of growing files as they are written, like `tail -f`. */
export class Follower {
  private readonly positions = new WeakMap<Document, TailPosition>();
  private polling = false;

  constructor(
    private readonly workspace: Workspace,
    private readonly read: typeof readTail,
  ) {}

  async start(document: Document) {
    if (document.path === null || document.following) return;
    if (!(await this.workspace.mayDiscard(document))) return;
    document.setFollowing(true);
    await this.update(document);
  }

  async stop(document: Document) {
    if (!document.following) return;
    document.setFollowing(false);
    this.positions.delete(document);
    await this.workspace.reload(document);
  }

  toggle(document: Document): Promise<void> {
    return document.following ? this.stop(document) : this.start(document);
  }

  /** Reads what was added to all followed files. */
  async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      for (const document of this.workspace.documents) {
        if (document.following) await this.update(document);
      }
    } finally {
      this.polling = false;
    }
  }

  private async update(document: Document) {
    try {
      const position = this.positions.get(document) ?? null;
      const appended = await this.read(document.path!, document.savedFormat.encoding, position);
      if (!document.following) return;
      this.positions.set(document, appended.position);
      if (appended.text || appended.restarted) document.append(appended.text, appended.restarted);
    } catch {
      // During a rotation the file may be gone for a moment; the next attempt will tell.
    }
  }
}
