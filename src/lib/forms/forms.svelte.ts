export type FormName = 'goToLine' | 'columnEditor' | 'settings';

/** The one form that may be open at a time. `FormHost` displays it. */
export class Forms {
  current: FormName | null = $state(null);

  /** A form is recording key presses, so shortcuts must not run. */
  capturing = $state(false);

  open(name: FormName) {
    this.current = name;
  }

  close() {
    this.current = null;
  }
}
