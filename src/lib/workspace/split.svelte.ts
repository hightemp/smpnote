import type { Document } from './document.svelte';
import type { Workspace } from './workspace.svelte';

export type Direction = 'row' | 'column';

/** One or two panes that display documents. The active document is that of the pane in use. */
export class Split {
  /** How the panes are arranged; null while there is only one. */
  direction: Direction | null = $state(null);
  focused: 0 | 1 = $state(0);
  private other: Document | null = $state.raw(null);

  constructor(private readonly workspace: Workspace) {}

  get panes(): (0 | 1)[] {
    return this.direction ? [0, 1] : [0];
  }

  documentIn(pane: 0 | 1): Document {
    const { active, documents } = this.workspace;
    if (pane === this.focused) return active;
    return this.other && documents.includes(this.other) ? this.other : active;
  }

  /** Adds a second pane with the same document, or turns an existing split. */
  open(direction: Direction) {
    if (!this.direction) {
      this.other = this.workspace.active;
      this.focused = 1;
    }
    this.direction = direction;
  }

  /** Leaves only the pane in use. */
  close() {
    this.direction = null;
    this.focused = 0;
    this.other = null;
  }

  focus(pane: 0 | 1) {
    if (pane === this.focused || !this.direction) return;
    const next = this.documentIn(pane);
    this.other = this.workspace.active;
    this.focused = pane;
    this.workspace.activate(next);
  }
}
