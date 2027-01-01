import { t } from '../i18n/i18n.svelte';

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

  /** Shows a message that only needs to be read. */
  async tell(message: string): Promise<void> {
    await this.ask({ message, buttons: [{ value: 'ok', label: t('dialog.ok') }], cancel: 'ok' });
  }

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
