import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = 'http://127.0.0.1:4444';
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

async function call(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${value?.error} ${value?.message}`);
  return value;
}

/** Retries `action` until it stops throwing. */
export async function eventually(action, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await action();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await sleep(200);
    }
  }
}

/** Starts the built application through tauri-driver. */
export async function launch(application) {
  const nativeDriver = process.env.NATIVE_DRIVER;
  const driver = spawn('tauri-driver', nativeDriver ? ['--native-driver', nativeDriver] : [], {
    stdio: ['ignore', 'inherit', 'inherit'],
    // The driver talks to the browser over loopback, which must bypass any system proxy.
    env: { ...process.env, no_proxy: 'localhost,127.0.0.1', NO_PROXY: 'localhost,127.0.0.1' },
  });
  const spawnFailure = new Promise((_, reject) => driver.once('error', reject));
  try {
    await Promise.race([eventually(() => call('GET', '/status')), spawnFailure]);
    const { sessionId } = await call('POST', '/session', {
      capabilities: { alwaysMatch: { 'tauri:options': { application } } },
    });
    const session = `/session/${sessionId}`;
    return {
      title: () => call('GET', `${session}/title`),
      async find(selector) {
        const body = { using: 'css selector', value: selector };
        const id = (await call('POST', `${session}/element`, body))[ELEMENT];
        return {
          text: () => call('GET', `${session}/element/${id}/text`),
          type: (text) => call('POST', `${session}/element/${id}/value`, { text }),
        };
      },
      async close() {
        await call('DELETE', session).catch(() => {});
        driver.kill();
      },
    };
  } catch (error) {
    driver.kill();
    throw error;
  }
}
