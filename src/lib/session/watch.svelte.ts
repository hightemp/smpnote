import type { Settings } from '../settings/settings.svelte';
import type { Workspace } from '../workspace/workspace.svelte';

/** Calls `onChange` whenever something that belongs to the session changes. */
export function watchWorkspace(
  workspace: Workspace,
  settings: Settings,
  onChange: () => void,
): () => void {
  return $effect.root(() => {
    $effect(() => {
      void [workspace.active, settings.values.restoreSession];
      for (const { state, path, format, dirty, language, pinned } of workspace.documents) {
        void [state, path, format, dirty, language, pinned];
      }
      onChange();
    });
  });
}
