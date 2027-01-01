import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launch } from './webdriver.js';

const binary = process.platform === 'win32' ? 'smpnote.exe' : 'smpnote';
let app;

before(async () => {
  app = await launch(resolve(process.env.APP ?? `src-tauri/target/release/${binary}`));
});
after(() => app?.close());

test('starts with an editor that accepts typing', async () => {
  const editor = await eventually(() => app.find('[role="textbox"]'));
  assert.equal(await app.title(), 'smpnote');
  await editor.type('hello');
  await eventually(async () => assert.equal((await editor.text()).trim(), 'hello'));
});

test('keeps the text of each tab when switching', async () => {
  const text = async () => (await (await app.find('[role="textbox"]')).text()).trim();
  await (await app.find('[aria-label="New tab"]')).click();
  await eventually(async () => assert.equal(await text(), ''));
  await (await app.find('[role="textbox"]')).type('second');
  await eventually(async () => assert.equal(await text(), 'second'));
  await (await app.find('[role="tab"]')).click();
  await eventually(async () => assert.equal(await text(), 'hello'));
});
