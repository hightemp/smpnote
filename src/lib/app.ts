import type { EditorView } from '@codemirror/view';
import { createCommands, type CommandContext } from './commands/commands';
import { Dialogs } from './dialog/dialogs.svelte';
import type { Editor } from './editor/editor';
import { t } from './i18n/i18n.svelte';
import { Menus } from './menu/menus.svelte';
import type { Settings } from './settings/settings.svelte';
import type { WindowFrame } from './window/frame.svelte';
import { createServices } from './workspace/services';
import type { Document } from './workspace/document.svelte';
import { Workspace } from './workspace/workspace.svelte';

interface Environment {
  settings: Settings;
  frame: WindowFrame;
  clipboard: CommandContext['clipboard'];
  documents?: Document[];
  activeId?: string | null;
}

/** Connects the parts of the program that the interface works with. */
export function createApp({ settings, frame, clipboard, documents, activeId }: Environment) {
  const dialogs = new Dialogs();
  const workspace = new Workspace(createServices(dialogs), documents, activeId);
  /** Set by the component that displays the editor. */
  const view: { editor: Editor | null } = { editor: null };
  const menus = new Menus(() => view.editor?.focus());
  const commands = createCommands({
    workspace,
    settings,
    clipboard,
    editor: (): EditorView | null => view.editor?.view ?? null,
    exit: () => frame.close(),
    reportClipboard: () => void dialogs.tell(t('error.clipboard')),
  });
  return { settings, frame, dialogs, workspace, view, menus, commands };
}

export type App = ReturnType<typeof createApp>;
