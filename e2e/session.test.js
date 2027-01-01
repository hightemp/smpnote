import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { application, eventually, launch, temporaryDirectory } from './webdriver.js';

const directory = temporaryDirectory();
const dataDirectory = temporaryDirectory();
const file = join(directory, 'note.txt');
let app;
after(() => app?.close());

const editor = () => app.find('[role="textbox"]');
const text = async () => (await (await editor()).text()).trim();
const tabs = async () => (await app.findAll('[role="tab"]')).map((tab) => tab.trim());
const unsaved = async () => (await app.findAll('[role="tab"] .dirty')).length;

/** Opens a file like a file manager does; the second process must exit by itself. */
async function openFromOutside(path) {
  const second = spawn(application, [path], {
    env: { ...process.env, SMPNOTE_DATA_DIR: dataDirectory },
    stdio: 'ignore',
  });
  await new Promise((resolve, reject) => second.once('exit', resolve).once('error', reject));
}

test('everything typed survives a crash and stays unsaved', async () => {
  writeFileSync(file, 'on disk');
  app = await launch({ dataDirectory });
  await eventually(editor);
  await openFromOutside(file);
  await eventually(async () => assert.deepEqual(await tabs(), ['note.txt']));
  await (await editor()).type('typed ');
  await (await app.find('[aria-label="New tab"]')).click();
  await eventually(async () => assert.equal(await text(), ''));
  await (await editor()).type('draft');
  await sleep(2500);
  await app.crash();

  app = await launch({ dataDirectory });
  await eventually(async () => assert.deepEqual(await tabs(), ['note.txt', 'new 1']));
  assert.equal(await unsaved(), 2);
  await eventually(async () => assert.equal(await text(), 'draft'));
  await (await app.find('[role="tab"]')).click();
  await eventually(async () => assert.match(await text(), /typed/));
  assert.match(await text(), /on disk/);
  assert.equal(readFileSync(file, 'utf8'), 'on disk', 'the file must not be touched');
});

test('undo works across launches', async () => {
  await (await editor()).type('\uE009z\uE000');
  await eventually(async () => assert.equal(await text(), 'on disk'));
  await eventually(async () => assert.equal(await unsaved(), 1));
});

test('a second launch opens its file in the running window', async () => {
  const other = join(directory, 'other.txt');
  writeFileSync(other, 'from outside');
  await openFromOutside(other);
  await eventually(async () => assert.deepEqual(await tabs(), ['note.txt', 'new 1', 'other.txt']));
  await eventually(async () => assert.equal(await text(), 'from outside'));
});
