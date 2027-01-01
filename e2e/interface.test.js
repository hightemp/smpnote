import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eventually, launch } from './webdriver.js';

let app;
before(async () => {
  app = await launch();
  await eventually(() => app.find('[role="textbox"]'));
});
after(() => app?.close());

const click = async (selector) => (await eventually(() => app.find(selector))).click();

test('tabs are reordered by dragging', async () => {
  const tabs = async () => (await app.findAll('[role="tab"]')).map((tab) => tab.trim());
  await click('[aria-label="New tab"]');
  await click('[aria-label="New tab"]');
  await eventually(async () => assert.deepEqual(await tabs(), ['new 1', 'new 2', 'new 3']));
  await app.drag('[role="tab"]', 110);
  await eventually(async () => assert.deepEqual(await tabs(), ['new 2', 'new 1', 'new 3']));
});

/** Opens the main menu and clicks through the labels. */
async function choose(...labels) {
  const [title, ...items] = labels;
  await click(`//*[@role="menubar"]/button[text()="${title}"]`);
  for (const item of items) {
    await click(`//*[@role="menu"]//*[contains(@role,"menuitem")][span[text()="${item}"]]`);
  }
}

test('the theme changes from the menu at once', async () => {
  const background = () => app.css('.cm-editor', 'background-color');
  assert.match(await background(), /255, 255, 255/);
  await choose('View', 'Theme', 'Dark');
  await eventually(async () => assert.match(await background(), /30, 32, 36/));
});

test('languages are highlighted', async () => {
  const editor = await app.find('[role="textbox"]');
  await editor.type('return value');
  await choose('View', 'Syntax', 'J', 'JavaScript');
  await eventually(async () =>
    assert.match(
      await app.css('//*[contains(@class,"cm-line")]/span[text()="return"]', 'color'),
      /201, 160, 255/,
    ),
  );
});

test('the document map shows the colors of the text and of the theme', async () => {
  await choose('View', 'Document map');
  const colors = () =>
    app.execute(`
      const canvas = document.querySelector('.minimap');
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const found = new Set();
      for (let i = 0; i < data.length; i += 4) found.add([...data.slice(i, i + 3)].join());
      return [...found];
    `);
  await eventually(async () => assert.ok((await colors()).includes('201,160,255')));
  await choose('View', 'Theme', 'Light');
  await eventually(async () => assert.ok((await colors()).includes('130,80,223')));
  await choose('View', 'Document map');
});

test('showing line breaks keeps the height of empty lines', async () => {
  const editor = await app.find('[role="textbox"]');
  await editor.type('\uE007\uE007');
  const height = () => app.css('.cm-line:nth-child(2)', 'height');
  const before = await height();
  await choose('View', 'Show spaces and line breaks');
  await eventually(() => app.find('.line-end-empty'));
  assert.equal(await height(), before);
  await choose('View', 'Show spaces and line breaks');
});

test('search selects a match and the selection stays visible', async () => {
  await (await app.find('[role="textbox"]')).type('\uE009f\uE000');
  await (await eventually(() => app.find('[role="search"] input'))).type('value\uE007');
  await eventually(() => app.find('.cm-selectionBackground'));
  await eventually(() => app.find('.highlight-search'));
  const depth = async (layer) => Number(await app.css(layer, 'z-index'));
  assert.ok((await depth('.cm-selectionLayer')) > (await depth('.search-layer')));
  await click('[aria-label="Close search"]');
});

test('the language of the interface changes from the menu at once', async () => {
  await choose('View', 'Language', 'Русский');
  await eventually(async () =>
    assert.deepEqual(await app.findAll('[role="menubar"] button'), [
      'Файл',
      'Правка',
      'Поиск',
      'Вид',
    ]),
  );
});
