interface CloseServices {
  /** Asks about unsaved text when no session will be stored. */
  confirmExit?(): Promise<boolean>;
  flush(): Promise<void>;
  hasUnsaved(): boolean;
  /** Asks whether to close although unsaved text will be lost. */
  confirmLoss(reason: string): Promise<boolean>;
}

/** Returns a function that stores the session and tells whether the window may close. */
export function createCloseGuard({ confirmExit, flush, hasUnsaved, confirmLoss }: CloseServices) {
  let busy = false;
  return async (): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    try {
      if (confirmExit && !(await confirmExit())) return false;
      await flush();
      return true;
    } catch (error) {
      return !hasUnsaved() || (await confirmLoss(String(error)));
    } finally {
      busy = false;
    }
  };
}
