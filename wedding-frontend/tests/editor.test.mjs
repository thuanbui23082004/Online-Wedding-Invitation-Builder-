import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
after(() => vite.close());
const { useEditorStore: store } = await vite.ssrLoadModule('/src/features/editor/store/editorStore.ts');
const { cardsApi } = await vite.ssrLoadModule('/src/api/cardsApi.ts');
const { templatesEditorApi } = await vite.ssrLoadModule('/src/api/templatesEditorApi.ts');
const state = store.getState;
globalThis.document = { getElementById: () => null, querySelector: () => null };
globalThis.window = { location: { href: 'http://localhost/design' }, history: { replaceState() {} } };

const image = 'data:image/webp;base64,' + 'A'.repeat(3 * 1024 * 1024);
const blocks = [
  { id: 'photo', blockType: 'image', posX: 0, posY: 0, height: 50, content: { src: image, opacity: 1 } },
  ...Array.from({ length: 199 }, (_, i) => ({
    id: String(i), blockType: 'text', posX: 0, posY: i, height: 50, content: { content: 'Hello' },
  })),
];
const load = async () => ({ blocks, settings: { canvasHeight: 2000, coverPage: { patternCustomImage: image } } });

test('selection and zoom are local, edits do not resend embedded images', async () => {
  const sent = [];
  cardsApi.getCard = load;
  cardsApi.patchCanvas = async (id, patch) => sent.push(JSON.stringify(patch));
  await state().loadCardData('card');
  state().selectElement('photo');
  state().setZoom(75);
  await state().saveNow();
  assert.equal(sent.length, 0);
  state().updateTextProp('4', 'content', 'My new title');
  await state().saveNow();
  state().updateElementPosition('photo', 11, 12);
  await state().saveNow();
  state().updateImageProp('photo', 'opacity', 0.5);
  state().updateCoverPageProps({ groomName: 'A' });
  await state().saveNow();
  assert.equal(sent.length, 3);
  assert.ok(sent.every(body => Buffer.byteLength(body) < 300 && !body.includes('base64')));
  assert.deepEqual(JSON.parse(sent[1]).blocks, [{ id: 'photo', blockType: 'image', posX: 11, posY: 12 }]);
  console.log('JSON bytes, full vs patches:', Buffer.byteLength(JSON.stringify(await load())), sent.map(body => Buffer.byteLength(body)));
});

test('undo shares immutable blocks, caps history, restores deletes with the same id', async () => {
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => sent.push(patch);
  await state().loadCardData('card');
  const first = state().elements[0];
  for (let n = 1; n <= 100; n++) {
    state().updateElementPosition('0', n, 0);
    state().pushHistory();
  }
  assert.equal(state().history.length, 51);
  assert.ok(state().history.every(entry => entry.elements[0] === first));
  state().undo();
  assert.equal(state().elements[1].x, 99);
  state().redo();
  assert.equal(state().elements[1].x, 100);
  await state().saveNow();
  state().deleteElement('0');
  await state().saveNow();
  assert.deepEqual(sent.at(-1).removed, ['0']);
  state().undo();
  await state().saveNow();
  assert.equal(sent.at(-1).blocks[0].create, true);
  assert.equal(sent.at(-1).blocks[0].id, '0');
});

test('serializes overlapping saves, including first creation', async () => {
  const pending = Promise.withResolvers();
  const sent = [];
  let creates = 0;
  cardsApi.createCard = async () => { creates++; return { id: 'new' }; };
  cardsApi.patchCanvas = async (id, patch) => {
    sent.push(patch);
    if (sent.length === 1) await pending.promise;
  };
  state().resetEditorToBlank();
  await state().saveNow();
  assert.equal(creates, 0);
  state().addTextElement();
  const a = state().saveNow();
  await new Promise(resolve => setImmediate(resolve));
  state().updateTextProp(state().elements[0].id, 'content', 'Second');
  const b = state().saveNow(true);
  assert.equal(sent.length, 1);
  pending.resolve();
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(creates, 1);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].blocks[0].id, sent[1].blocks[0].id);
  assert.deepEqual(sent[1].blocks[0].content, { content: 'Second' });
  assert.equal(state().hasUnsavedChanges(), false);
});

test('stale loads cannot replace a template, failed loads cannot save', async t => {
  t.mock.method(console, 'error', () => {});
  const pending = Promise.withResolvers();
  cardsApi.getCard = () => pending.promise;
  templatesEditorApi.getTemplateCanvas = load;
  const first = state().loadCardData('old');
  assert.equal(await state().saveNow(true), false);
  await state().loadTemplateData('template');
  pending.resolve({ blocks: [] });
  await first;
  assert.equal(state().templateId, 'template');
  assert.equal(state().elements.length, 200);
  cardsApi.getCard = async () => { throw Error('offline'); };
  await state().loadCardData('missing');
  assert.equal(await state().saveNow(true), false);
  assert.equal(state().loadFailed, true);
});

test('lost acknowledgment followed by undo retries in order', async t => {
  t.mock.method(console, 'error', () => {});
  cardsApi.getCard = load;
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => {
    sent.push(patch);
    if (sent.length === 1) throw Error('timeout');
  };
  await state().loadCardData('card');
  state().deleteElement('3');
  assert.equal(await state().saveNow(), false);
  assert.equal(state().hasUnsavedChanges(), true);
  state().undo();
  assert.equal(await state().saveNow(true), true);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(sent[2].blocks[0].create, true);
});

test('image uploads use URLs, and a completed upload cannot edit another document', async () => {
  const { assetsApi } = await vite.ssrLoadModule('/src/api/assetsApi.ts');
  const file = new File(['fake image'], 'photo.webp', { type: 'image/webp' });
  const apply = url => state().addImageElement(url, file.name, 10, 12);
  assetsApi.uploadAsset = async () => ({ id: 'upload', url: 'https://example.org/photo.webp' });
  const sent = [];
  templatesEditorApi.patchCanvas = async (id, patch) => sent.push(patch);
  templatesEditorApi.getTemplateCanvas = async () => ({ blocks: [], background: { canvasHeight: 2000 } });
  await state().loadTemplateData('template');
  await state().uploadImages([file], apply);
  await state().saveNow();
  assert.equal(sent[0].blocks[0].content.src, 'https://example.org/photo.webp');
  const pending = Promise.withResolvers();
  assetsApi.uploadAsset = () => pending.promise;
  const upload = state().uploadImages([file], apply);
  await state().loadTemplateData('next');
  pending.resolve({ id: 'stale', url: 'https://example.org/stale.webp' });
  await upload;
  assert.equal(state().elements.length, 0);
  assert.equal(state().pendingUploads, 0);
});

test('a rejected large request does not block the next smaller change', async t => {
  t.mock.method(console, 'error', () => {});
  cardsApi.getCard = load;
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => {
    sent.push(patch);
    if (sent.length === 1) throw { isAxiosError: true, response: { status: 413 } };
  };
  await state().loadCardData('card');
  state().duplicateElement('photo');
  assert.equal(await state().saveNow(), false);
  state().undo();
  state().updateTextProp('3', 'content', 'New');
  assert.equal(await state().saveNow(), true);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].blocks[0].content, { content: 'New' });
});

test('a failed first patch on a newly created card stays dirty and retries on the same card', async t => {
  t.mock.method(console, 'error', () => {});
  state().resetEditorToBlank();
  const sent = [];
  cardsApi.createCard = async () => ({ id: 'created' });
  cardsApi.patchCanvas = async (id, body) => {
    sent.push({ id, body });
    if (sent.length === 1) throw { isAxiosError: true, response: { status: 413 } };
  };
  state().addTextElement();
  assert.equal(await state().saveNow(), false);
  assert.equal(state().hasUnsavedChanges(), true);
  assert.equal(state().autoSaveStatus, 'tooLarge');
  assert.equal(await state().saveNow(), false);
  assert.equal(sent.length, 1);
  state().updateTextProp(state().elements[0].id, 'content', 'Short');
  assert.equal(await state().saveNow(), true);
  assert.equal(sent[1].id, 'created');
  assert.equal(sent[1].body.blocks[0].content.content, 'Short');
  assert.equal(state().hasUnsavedChanges(), false);
});

test('switching documents during a save finishes only edits from the departing document', async () => {
  cardsApi.getCard = load;
  const pending = Promise.withResolvers();
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => {
    sent.push([id, patch.blocks[0].content.content]);
    if (sent.length === 1) await pending.promise;
  };
  await state().loadCardData('A');
  state().updateTextProp('2', 'content', 'First');
  const saving = state().saveNow();
  state().updateTextProp('2', 'content', 'Second');
  await state().loadCardData('B');
  state().updateTextProp('2', 'content', 'Next');
  pending.resolve();
  assert.equal(await saving, false);
  assert.equal(state().cardId, 'B');
  assert.equal(state().hasUnsavedChanges(), true);
  await state().saveNow();
  assert.deepEqual(sent, [['A', 'First'], ['A', 'Second'], ['B', 'Next']]);
});

test('reverted changes do not send empty blocks, locked elements retain geometry on edits and undo', async () => {
  cardsApi.getCard = load;
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => sent.push(patch);
  await state().loadCardData('card');
  state().updateTextProp('4', 'content', 'Change');
  state().updateTextProp('4', 'content', 'Hello');
  await state().saveNow();
  assert.equal(sent.length, 0);
  state().togglePositionLock('photo');
  state().updateElementPosition('photo', 80, 90);
  state().alignElementToPage('photo', 'middle');
  await state().saveNow();
  assert.deepEqual(sent[0].blocks, [{ id: 'photo', blockType: 'image', isLocked: true }]);
  state().undo();
  state().alignElementToPage('photo', 'middle');
  assert.equal(state().elements[0].y, 975);
  await state().saveNow();
  assert.equal(sent[1].blocks[0].isLocked, false);
});

test('undo and redo restore the cover, music, size and form options', async () => {
  state().resetEditorToBlank();
  state().addFormElement();
  const original = state().elements[0];
  const cover = state().coverPageProps;
  state().updateCoverPageProps({ groomName: 'Test' });
  state().setMusic({ src: 'music.mp3' });
  state().setCanvasSize(480, 2700);
  state().pushHistory();
  state().updateFormProps(original.id, { showAttendance: !original.formProps.showAttendance });
  state().undo();
  assert.equal(state().elements[0], original);
  state().undo();
  assert.equal(state().canvasHeight, 2000);
  state().undo();
  assert.equal(state().music, null);
  state().undo();
  assert.equal(state().coverPageProps, cover);
  for (let i = 0; i < 4; i++) state().redo();
  assert.equal(state().coverPageProps.groomName, 'Test');
  assert.equal(state().canvasWidth, 480);
  assert.equal(state().music.src, 'music.mp3');
  assert.equal(state().elements[0].formProps.showAttendance, !original.formProps.showAttendance);
});

test('legacy partial styles are usable and overhanging images do not resize the entire card', async () => {
  cardsApi.getCard = async () => ({
    settings: { canvasHeight: 700, coverPage: {enabled: false} },
    blocks: [{ id: 'legacy', blockType: 'text', posY: 665, height: 100, content: { content: 'Legacy' } }],
  });
  const sent = [];
  cardsApi.patchCanvas = async (id, patch) => sent.push(JSON.parse(JSON.stringify(patch)));
  await state().loadCardData('legacy-card');
  assert.equal(state().canvasHeight, 700);
  assert.equal(state().elements[0].textProps.opacity, 1);
  assert.equal(state().elements[0].textProps.lineHeight, 1.5);
  state().updateElementPosition('legacy', 12, 665);
  await state().saveNow();
  assert.deepEqual(sent, [{blocks: [{ id: 'legacy', blockType: 'text', posX: 12 }], removed: []}]);
});

test('copying is non-destructive, pasting uses the copied values, undo retains the selected block', () => {
  state().resetEditorToBlank();
  state().addTextElement();
  const original = state().selectedElement;
  state().updateTextProp(original.id, 'content', 'New title');
  state().pushHistory();
  state().undo();
  assert.equal(state().selectedElement, original);
  state().redo();
  assert.equal(state().selectedElement.textProps.content, 'New title');
  state().deleteElement(original.id);
  state().pasteElement(original);
  assert.equal(state().elements.length, 1);
  assert.notEqual(state().selectedElement.id, original.id);
  assert.equal(state().selectedElement.textProps.content, original.textProps.content);
  state().undo();
  assert.equal(state().elements.length, 0);
  assert.equal(state().selectedElement, null);
});

test('resizing preserves the opposite corner at any angle and shrinks proportionally on a single axis', async () => {
  const { resizeFromHandle } = await vite.ssrLoadModule('/src/features/editor/components/canvasGestures.ts');
  const photo = { x: 0, y: 0, width: 200, height: 100, rotation: 0, imageProps: { lockAspectRatio: true } };
  const smaller = resizeFromHandle(photo, 'br', -50, 0);
  assert.equal(smaller.width, 160);
  assert.equal(smaller.height, 80);
  assert.equal(smaller.x, 0);
  assert.equal(smaller.y, 0);
  const side = resizeFromHandle(photo, 'mr', 30, 15);
  assert.ok(Math.abs(side.width - 230) < 0.001);
  assert.equal(side.height + 2 * side.y, photo.height);
  for (const rotation of [0, 15, 90, 120, 225, 315]) {
    const start = { ...photo, rotation };
    const result = resizeFromHandle(start, 'br', 60, -20);
    const r = rotation * Math.PI / 180;
    const corner = el => [el.x + (el.width * (1 - Math.cos(r)) + el.height * Math.sin(r)) / 2,
      el.y + (el.height * (1 - Math.cos(r)) - el.width * Math.sin(r)) / 2];
    corner(start).forEach((point, index) => assert.ok(Math.abs(point - corner(result)[index]) < 0.001));
    assert.equal(result.width / result.height, 2);
  }
});
