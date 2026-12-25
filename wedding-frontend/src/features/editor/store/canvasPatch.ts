import type { CanvasPatch } from '../../../api/cardsApi';
import type { CanvasElement, EditorState } from '../types/editor.types';

export const canvasKeys = [
  'elements', 'canvasBackground', 'music', 'canvasWidth', 'canvasHeight',
  'autoScroll', 'autoScrollSpeed', 'coverPageProps',
] as const;

export type Snapshot = Pick<EditorState, typeof canvasKeys[number]>;

export function snapshot(state: EditorState): Snapshot {
  const { elements, canvasBackground, music, canvasWidth, canvasHeight, autoScroll, autoScrollSpeed, coverPageProps } = state;
  return { elements, canvasBackground, music, canvasWidth, canvasHeight, autoScroll, autoScrollSpeed, coverPageProps };
}

export function sameCanvas(a: Snapshot, b: Snapshot) {
  return canvasKeys.every((key) => a[key] === b[key]);
}

const blockTypes = {
  text: ['text', 'textProps'],
  image: ['image', 'imageProps'],
  shape: ['shape', 'shapeProps'],
  countdown: ['countdown', 'countdownProps'],
  map: ['map', 'mapProps'],
  qr_code: ['qr_code', 'qrGiftBoxProps'],
  calendar: ['calendar', 'calendarProps'],
  album: ['gallery', 'albumProps'],
  form: ['rsvp_form', 'formProps'],
  button_contact: ['button', 'buttonContactProps'],
} as const;

function changes(current: object, previous?: object) {
  if (current === previous) return;
  const entries = Object.entries(current).filter(([key, value]) =>
    value !== undefined && (!previous || Reflect.get(previous, key) !== value),
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function blockPatch(el: CanvasElement, prev?: CanvasElement): CanvasPatch['blocks'][number] {
  const [blockType, prop] = blockTypes[el.type];
  const block: CanvasPatch['blocks'][number] = { id: el.id, blockType };
  if (!prev) block.create = true;
  if (el.x !== prev?.x) block.posX = el.x;
  if (el.y !== prev?.y) block.posY = el.y;
  for (const key of ['width', 'height', 'rotation', 'zIndex'] as const) {
    if (el[key] !== prev?.[key]) Object.assign(block, { [key]: el[key] });
  }
  if (!!el.isLocked !== !!prev?.isLocked) block.isLocked = !!el.isLocked;
  if (el.animationProps !== prev?.animationProps) block.style = el.animationProps ?? {};
  const current = el[prop] ?? {};
  const old = prev?.[prop];
  if (current !== old) {
    const content = changes(current, old);
    if (content) block.content = content;
    // Undefined is omitted by JSON (e.g. switching a gallery back to a single image).
    const unset = Object.keys(old ?? {}).filter(key => old && Reflect.get(old, key) !== undefined && Reflect.get(current, key) === undefined);
    if (unset.length) block.unset = unset;
  }
  return block;
}

export function buildPatch(now: Snapshot, before: Snapshot | null, template: boolean): CanvasPatch | null {
  const patch: CanvasPatch = { blocks: [], removed: [] };
  if (now.elements !== before?.elements) {
    const previous = new Map(before?.elements.map(el => [el.id, el]));
    for (const el of now.elements) {
      const old = previous.get(el.id);
      previous.delete(el.id);
      if (el === old) continue;
      const block = blockPatch(el, old);
      // Editing and then reverting before the debounce elapsed needs no request.
      if (Object.keys(block).length > 2) patch.blocks.push(block);
    }
    patch.removed = Array.from(previous.keys());
  }
  patch.background = changes(now.canvasBackground, before?.canvasBackground);
  patch.coverPage = changes(now.coverPageProps, before?.coverPageProps);
  const settings = changes({
    music: now.music, canvasHeight: now.canvasHeight,
    autoScroll: now.autoScroll, autoScrollSpeed: now.autoScrollSpeed,
    ...(!template && { canvasWidth: now.canvasWidth }),
  }, before ?? undefined);
  patch.settings = settings;
  if (template && now.canvasWidth !== before?.canvasWidth) patch.canvasWidth = now.canvasWidth;
  return patch.blocks.length || patch.removed.length || patch.background || patch.coverPage ||
    patch.settings || patch.canvasWidth ? patch : null;
}
