import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launch, openFromOutside, temporaryDirectory } from './webdriver.js';

const directory = temporaryDirectory();
const dataDirectory = temporaryDirectory();
const file = join(directory, 'log.txt');
let app;

before(async () => {
  writeFileSync(file, 'first');
  app = await launch({
    dataDirectory,
    settings: { restoreSession: false, shortcuts: { 'view.follow': 'Mod+M' } },
  });
  await eventually(() => app.find('[role="textbox"]'));
  await openFromOutside(file, dataDirectory);
  await eventually(async () => assert.equal(await text(), 'first'));
});
after(() => app?.close());

const editor = () => app.find('[role="textbox"]');
const text = async () => (await (await editor()).text()).trim();
const answer = async (label) =>
  (
    await eventually(() => app.find(`//*[@role="alertdialog"]//button[contains(.,"${label}")]`))
  ).click();

test('a file changed by another program is loaded on request', async () => {
  writeFileSync(file, 'changed outside');
  await answer('Load from disk');
  await eventually(async () => assert.equal(await text(), 'changed outside'));
});

test('unsaved text wins when the user says so, and is then saved', async () => {
  await (await editor()).type('mine ');
  writeFileSync(file, 'changed again');
  await answer('Keep my text');
  await (await editor()).type('\uE009s\uE000');
  await eventually(() => assert.match(readFileSync(file, 'utf8'), /mine/));
});

test('a followed file grows by itself; its shortcut is a custom one', async () => {
  await (await editor()).type('\uE009m\uE000');
  await eventually(async () =>
    assert.equal(await (await editor()).attribute('aria-readonly'), 'true'),
  );
  appendFileSync(file, '\nnew line');
  await eventually(async () => assert.match(await text(), /new line$/));
  assert.equal((await app.findAll('.dirty')).length, 0);
  await (await editor()).type('\uE009m\uE000');
});

test('without sessions no text is stored', async () => {
  await (await app.find('[aria-label="New tab"]')).click();
  await eventually(async () => assert.equal(await text(), ''));
  await (await editor()).type('secret');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(readdirSync(join(dataDirectory, 'session/backups')), []);
  assert.deepEqual(readdirSync(join(dataDirectory, 'session/history')), []);
});
