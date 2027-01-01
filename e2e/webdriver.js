import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = 'http://127.0.0.1:4444';
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

async function call(method, path, body, timeoutMs = 30_000) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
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

/** Kills the driver with its children; orphans would keep our stdio open and hang the test run. */
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // The process group is already gone.
  }
}

const windows = process.platform === 'win32';

export const application = resolve(
  process.env.APP ?? `src-tauri/target/release/smpnote${windows ? '.exe' : ''}`,
);

/** A fresh directory, so that tests never touch the real session of the user. */
export const temporaryDirectory = () => mkdtempSync(join(tmpdir(), 'smpnote-e2e-'));

/** Starts the built application through tauri-driver. */
export async function launch({ args = [], dataDirectory = temporaryDirectory() } = {}) {
  const capabilities = {
    capabilities: { alwaysMatch: { 'tauri:options': { application, args } } },
  };
  const nativeDriver = process.env.NATIVE_DRIVER;
  const driver = spawn('tauri-driver', nativeDriver ? ['--native-driver', nativeDriver] : [], {
    stdio: ['ignore', 'inherit', 'inherit'],
    detached: process.platform !== 'win32',
    // The driver talks to the browser over loopback, which must bypass any system proxy.
    env: {
      ...process.env,
      no_proxy: 'localhost,127.0.0.1',
      NO_PROXY: 'localhost,127.0.0.1',
      SMPNOTE_DATA_DIR: dataDirectory,
    },
  });
  const spawnFailure = new Promise((_, reject) => driver.once('error', reject));
  try {
    await Promise.race([eventually(() => call('GET', '/status')), spawnFailure]);
    const { sessionId } = await call('POST', '/session', capabilities, 60_000);
    const session = `/session/${sessionId}`;
    return {
      title: () => call('GET', `${session}/title`),
      async find(selector) {
        const body = { using: 'css selector', value: selector };
        const id = (await call('POST', `${session}/element`, body))[ELEMENT];
        return {
          text: () => call('GET', `${session}/element/${id}/text`),
          click: () => call('POST', `${session}/element/${id}/click`, {}),
          type: (text) => call('POST', `${session}/element/${id}/value`, { text }),
        };
      },
      async findAll(selector) {
        const body = { using: 'css selector', value: selector };
        const found = await call('POST', `${session}/elements`, body);
        return Promise.all(
          found.map((element) => call('GET', `${session}/element/${element[ELEMENT]}/text`)),
        );
      },
      /** Ends the program like a crash would: without any chance to save. */
      async crash() {
        if (windows) spawnSync('taskkill', ['/F', '/T', '/IM', 'smpnote.exe']);
        else spawnSync('pkill', ['-9', '-f', application]);
        await this.close();
      },
      async close() {
        await call('DELETE', session).catch(() => {});
        killTree(driver);
      },
    };
  } catch (error) {
    killTree(driver);
    throw error;
  }
}
