export interface Delays {
  /** Pause after the last change, in milliseconds. */
  idle: number;
  /** Longest time a change may stay unsaved. */
  max: number;
}

/** Decides when to save: soon after typing stops, and regularly while it continues. */
export class Autosave {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = false;
  private pendingSince = 0;
  private running: Promise<void> | null = null;
  private failing = false;

  constructor(
    private readonly save: () => Promise<void>,
    /** Called for the first of several consecutive background failures. */
    private readonly onError: (error: unknown) => void,
    private readonly delays: () => Delays,
  ) {}

  /** Notes that something changed. */
  touch() {
    const now = Date.now();
    if (!this.pending) this.pendingSince = now;
    this.pending = true;
    const { idle, max } = this.delays();
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.saveInBackground(),
      Math.max(0, Math.min(idle, this.pendingSince + max - now)),
    );
  }

  /** Saves now. Resolves when everything known so far is stored; rejects when it cannot be. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.pending = true;
    // A save in progress may have missed the latest changes; its failure is handled by its caller.
    while (this.running) await this.running.catch(() => {});
    if (!this.pending) return;
    this.pending = false;
    this.running = this.save();
    try {
      await this.running;
      this.failing = false;
    } catch (error) {
      this.pending = true;
      throw error;
    } finally {
      this.running = null;
    }
  }

  /** Like `flush`, but failures go to `onError`. */
  saveInBackground() {
    this.flush().catch((error: unknown) => {
      if (!this.failing) this.onError(error);
      this.failing = true;
    });
  }

  dispose() {
    clearTimeout(this.timer);
  }
}
