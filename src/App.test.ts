import { render, screen } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import App from './App.svelte';

it('opens with a focused, editable text area', () => {
  render(App);
  const editor = screen.getByRole('textbox', { name: 'Editor' });
  expect(editor).toHaveAttribute('contenteditable', 'true');
  expect(editor).toHaveFocus();
});
