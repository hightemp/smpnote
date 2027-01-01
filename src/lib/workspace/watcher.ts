import type { checkFiles } from '../files';
import type { Document } from './document.svelte';
import type { Workspace } from './workspace.svelte';

export interface WatcherServices {
  checkFiles: typeof checkFiles;
  /** Asks whether to load the changed file; `dirty` when that would drop unsaved text. */
  confirmReload(title: string, dirty: boolean): Promise<boolean>;
  /** Asks whether to keep the text of a deleted file. */
  confirmKeepMissing(title: string): Promise<boolean>;
  /** Whether files without unsaved text are reloaded without asking. */
  autoReload(): boolean;
}

/**
 * Notices changes made by other programs. It compares files regularly instead of relying on system
 * notifications, which are missing on network drives and misleading when files are replaced.
 */
export class Watcher {
  private running: Promise<void> | null = null;
  /** Programs often delete a file for a moment while saving, so the first absence is ignored. */
  private readonly absent = new WeakSet<Document>();

  constructor(
    private readonly workspace: Workspace,
    private readonly services: WatcherServices,
  ) {}

  /** Checks all open files. Joins a check that is already running. */
  check(): Promise<void> {
    this.running ??= this.checkNow().finally(() => (this.running = null));
    return this.running;
  }

  private async checkNow() {
    const watched = this.workspace.documents.flatMap((document) => {
      const { path, fingerprint, following } = document;
      const relevant = path !== null && fingerprint && !following;
      return relevant && !this.workspace.isSaving(document)
        ? [{ document, path, fingerprint }]
        : [];
    });
    if (watched.length === 0) return;
    const checks = await this.services.checkFiles(
      watched.map(({ path, fingerprint }) => ({ path, fingerprint })),
    );
    for (const [index, { document, fingerprint }] of watched.entries()) {
      const check = checks[index]!;
      const outdated =
        document.fingerprint !== fingerprint ||
        this.workspace.isSaving(document) ||
        !this.workspace.documents.includes(document);
      if (outdated) continue;
      if (check.state !== 'missing') this.absent.delete(document);

      if (check.state === 'unchanged') {
        document.fingerprint = check.fingerprint;
        document.missing = false;
      } else if (check.state === 'missing') await this.handleMissing(document);
      else {
        const { dirty, title } = document;
        const reload =
          (!dirty && this.services.autoReload()) ||
          (await this.services.confirmReload(title, dirty));
        if (reload) await this.workspace.reload(document);
        else document.keepOwnText(check.fingerprint);
      }
    }
  }

  private async handleMissing(document: Document) {
    if (document.missing) return;
    if (!this.absent.has(document)) {
      this.absent.add(document);
      return;
    }
    if (await this.services.confirmKeepMissing(document.title)) document.keepOwnText(null);
    else await this.workspace.close(document);
  }
}
