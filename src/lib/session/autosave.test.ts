import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosave } from './autosave';

const save = vi.fn<() => Promise<void>>();
const onError = vi.fn<(error: unknown) => void>();
let autosave: Autosave;

beforeEach(() => {
  vi.useFakeTimers();
  save.mockReset().mockResolvedValue();
  onError.mockReset();
  autosave = new Autosave(save, onError, () => ({ idle: 500, max: 2000 }));
});
afterEach(() => vi.useRealTimers());

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('Autosave', () => {
  it('saves once, shortly after the last change', async () => {
    autosave.touch();
    await pass(400);
    autosave.touch();
    await pass(499);
    expect(save).not.toHaveBeenCalled();
    await pass(1);
    expect(save).toHaveBeenCalledOnce();
    await pass(10_000);
    expect(save).toHaveBeenCalledOnce();
  });

  it('does not wait for a pause longer than the limit', async () => {
    for (let i = 0; i < 50; i++) {
      autosave.touch();
      await pass(100);
    }
    expect(save.mock.calls.length).toBe(2);
  });

  it('flushes immediately and drops the pending timer', async () => {
    autosave.touch();
    await autosave.flush();
    expect(save).toHaveBeenCalledOnce();
    await pass(1000);
    expect(save).toHaveBeenCalledOnce();
  });

  it('never saves twice at the same time and includes late changes in a flush', async () => {
    let finish = () => {};
    save.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    autosave.touch();
    await pass(500);
    autosave.touch();
    const flushed = autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
    finish();
    await flushed;
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('reports a failure once and retries with the next change', async () => {
    save.mockRejectedValueOnce('disk full').mockRejectedValueOnce('disk full');
    for (let i = 0; i < 3; i++) {
      autosave.touch();
      await pass(500);
    }
    expect(onError.mock.calls).toEqual([['disk full']]);
    expect(save).toHaveBeenCalledTimes(3);
  });

  it('lets the caller of flush see the failure', async () => {
    save.mockRejectedValue('disk full');
    await expect(autosave.flush()).rejects.toBe('disk full');
    expect(onError).not.toHaveBeenCalled();
  });
});
