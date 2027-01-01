export type FormName = 'goToLine' | 'columnEditor';

/** The one form that may be open at a time. `FormHost` displays it. */
export class Forms {
  current: FormName | null = $state(null);

  open(name: FormName) {
    this.current = name;
  }

  close() {
    this.current = null;
  }
}
