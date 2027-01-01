import { beforeEach, expect, it, vi } from 'vitest';
import { createCloseGuard } from './close';

const flush = vi.fn<() => Promise<void>>();
const hasUnsaved = vi.fn<() => boolean>();
const confirmLoss = vi.fn<(reason: string) => Promise<boolean>>();
const mayClose = () => createCloseGuard({ flush, hasUnsaved, confirmLoss })();

beforeEach(() => {
  flush.mockReset().mockResolvedValue();
  hasUnsaved.mockReset().mockReturnValue(true);
  confirmLoss.mockReset().mockResolvedValue(false);
});

it('closes without questions once the session is stored', async () => {
  expect(await mayClose()).toBe(true);
  expect(confirmLoss).not.toHaveBeenCalled();
});

it('asks before losing text when the session cannot be stored', async () => {
  flush.mockRejectedValue('disk full');
  expect(await mayClose()).toBe(false);
  expect(confirmLoss).toHaveBeenCalledWith('disk full');
  confirmLoss.mockResolvedValue(true);
  expect(await mayClose()).toBe(true);
});

it('closes when there is nothing to lose', async () => {
  flush.mockRejectedValue('disk full');
  hasUnsaved.mockReturnValue(false);
  expect(await mayClose()).toBe(true);
});

it('ignores repeated requests while one is being handled', async () => {
  let finish = () => {};
  flush.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  const guard = createCloseGuard({ flush, hasUnsaved, confirmLoss });
  const first = guard();
  expect(await guard()).toBe(false);
  finish();
  expect(await first).toBe(true);
});
