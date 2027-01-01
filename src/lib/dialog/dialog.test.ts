import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import DialogHost from './DialogHost.svelte';
import { Dialogs } from './dialogs.svelte';

const question = {
  message: 'Save changes?',
  buttons: [
    { value: 'save', label: 'Save' },
    { value: 'discard', label: "Don't save" },
  ],
  cancel: 'cancel',
} as const;

it('resolves with the chosen button', async () => {
  const dialogs = new Dialogs();
  render(DialogHost, { dialogs });
  const answer = dialogs.ask(question);
  const button = await screen.findByRole('button', { name: "Don't save" });
  expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Save changes?');
  await fireEvent.click(button);
  expect(await answer).toBe('discard');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('treats Escape as cancel', async () => {
  const dialogs = new Dialogs();
  render(DialogHost, { dialogs });
  const answer = dialogs.ask(question);
  await fireEvent(
    await screen.findByRole('alertdialog'),
    new Event('cancel', { cancelable: true }),
  );
  expect(await answer).toBe('cancel');
});

it('shows questions one at a time', async () => {
  const dialogs = new Dialogs();
  render(DialogHost, { dialogs });
  const first = dialogs.ask(question);
  const second = dialogs.ask({ ...question, message: 'Another?' });
  await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
  await first;
  expect(await screen.findByText('Another?')).toBeInTheDocument();
  await fireEvent.click(screen.getByRole('button', { name: "Don't save" }));
  expect(await second).toBe('discard');
});
