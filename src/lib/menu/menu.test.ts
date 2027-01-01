import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../commands/command';
import MenuBar from './MenuBar.svelte';
import MenuHost from './MenuHost.svelte';
import { Menus, type MenuEntry } from './menus.svelte';

const run = vi.fn<(id: string) => void>();
const command = (id: string, extra: Partial<Command> = {}): Command => ({
  label: () => id,
  run: () => run(id),
  ...extra,
});
const entries: MenuEntry[] = [
  command('Alpha', { shortcut: 'Mod+A' }),
  'separator',
  command('Beta', { enabled: () => false }),
  command('Gamma', { checked: () => true }),
  { label: () => 'More', entries: [command('Inner')] },
];

let menus: Menus;
const closed = vi.fn();
beforeEach(() => {
  run.mockReset();
  closed.mockReset();
  menus = new Menus(closed);
});

const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });
const focused = () => document.activeElement?.textContent?.trim();

describe('context menu', () => {
  beforeEach(async () => {
    render(MenuHost, { menus });
    menus.openAt({ x: 10, y: 10 }, entries);
    await screen.findByRole('menu');
  });

  it('shows labels, shortcuts and states', () => {
    expect(screen.getByRole('menuitem', { name: /Alpha/ })).toHaveTextContent('Ctrl+A');
    expect(screen.getByRole('menuitem', { name: 'Beta' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Gamma' })).toBeChecked();
  });

  it('runs a command once, after closing', async () => {
    run.mockImplementation(() => expect(menus.current).toBeNull());
    await fireEvent.click(screen.getByRole('menuitem', { name: /Alpha/ }));
    expect(run.mock.calls).toEqual([['Alpha']]);
    expect(closed).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('does not run disabled commands', async () => {
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Beta' }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('is controlled with the keyboard', async () => {
    expect(focused()).toContain('Alpha');
    await key('ArrowDown');
    expect(focused()).toBe('Gamma');
    await key('End');
    expect(focused()).toContain('More');
    await key('ArrowDown');
    expect(focused()).toContain('Alpha');
    await key('g');
    expect(focused()).toBe('Gamma');
    await key('Enter');
    expect(run.mock.calls).toEqual([['Gamma']]);
  });

  it('opens and closes submenus with arrows', async () => {
    await key('End');
    await key('ArrowRight');
    expect(focused()).toBe('Inner');
    await key('ArrowLeft');
    expect(focused()).toContain('More');
    await key('ArrowRight');
    await key('Enter');
    expect(run.mock.calls).toEqual([['Inner']]);
  });

  it('closes with Escape and with a click outside', async () => {
    await key('Escape');
    expect(screen.queryByRole('menu')).toBeNull();
    menus.openAt({ x: 0, y: 0 }, entries);
    await screen.findByRole('menu');
    await fireEvent.pointerDown(document.body);
    expect(menus.current).toBeNull();
  });
});

describe('menu bar', () => {
  const bar = [
    { label: () => 'File', entries: [command('New')] },
    { label: () => 'Edit', entries: [command('Undo')] },
  ];
  beforeEach(() => {
    render(MenuBar, { menus, bar });
    render(MenuHost, { menus });
  });
  const title = (name: string) => within(screen.getByRole('menubar')).getByText(name);

  it('opens on press and follows the pointer', async () => {
    await fireEvent.pointerDown(title('File'));
    expect(await screen.findByRole('menuitem', { name: 'New' })).toBeInTheDocument();
    await fireEvent.pointerEnter(title('Edit'));
    expect(await screen.findByRole('menuitem', { name: 'Undo' })).toBeInTheDocument();
    expect(title('Edit')).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.pointerDown(title('Edit'));
    expect(menus.current).toBeNull();
  });

  it('opens with F10 and switches with arrows', async () => {
    await fireEvent.keyDown(window, { key: 'F10', code: 'F10' });
    await screen.findByRole('menuitem', { name: 'New' });
    await key('ArrowRight');
    await screen.findByRole('menuitem', { name: 'Undo' });
    await key('ArrowRight');
    await screen.findByRole('menuitem', { name: 'New' });
    await key('ArrowLeft');
    expect(await screen.findByRole('menuitem', { name: 'Undo' })).toBeInTheDocument();
  });
});
