import { getCurrentWindow } from '@tauri-apps/api/window';

/** True while files are held over the window. */
export const dropTarget = $state({ active: false });

/** Opens files that are dropped onto the window. */
export async function acceptDroppedFiles(open: (path: string) => Promise<void>) {
  await getCurrentWindow().onDragDropEvent(async ({ payload }) => {
    // Moves of text inside the editor are reported as well, but without paths.
    if (payload.type === 'enter') dropTarget.active = payload.paths.length > 0;
    else if (payload.type !== 'over') dropTarget.active = false;
    if (payload.type === 'drop') for (const path of payload.paths) await open(path);
  });
}
