export interface Question<Value extends string = string> {
  message: string;
  /** The first button is the default one. */
  buttons: readonly { value: Value; label: string }[];
  /** Answer given by Escape. */
  cancel: Value;
}

/** Modal questions, shown one at a time by `DialogHost`. */
export class Dialogs {
  current: { question: Question; answer: (value: string) => void } | null = $state.raw(null);
  private queue: Promise<unknown> = Promise.resolve();

  ask<Value extends string>(question: {
    message: string;
    buttons: readonly { value: Value; label: string }[];
    cancel: NoInfer<Value> | 'cancel';
  }): Promise<Value | 'cancel'> {
    const result = this.queue.then(
      () =>
        new Promise<string>((resolve) => {
          const answer = (value: string) => {
            this.current = null;
            resolve(value);
          };
          this.current = { question, answer };
        }),
    );
    this.queue = result;
    return result as Promise<Value | 'cancel'>;
  }
}
