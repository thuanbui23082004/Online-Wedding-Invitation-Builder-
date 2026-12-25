import { isAxiosError } from 'axios';
import { cardsApi } from '../../../api/cardsApi';
import { templatesEditorApi } from '../../../api/templatesEditorApi';
import type { EditorState } from '../types/editor.types';
import { buildPatch, sameCanvas, snapshot, type Snapshot } from './canvasPatch';

// One session per open document. Late responses must never update the next document.
export function createSaveSession(
  get: () => EditorState,
  set: (update: Partial<EditorState>) => void,
) {
  let baseline: Snapshot | null = null;
  let departing: Snapshot | null = null;
  let needsFirstPatch = false;
  let rejected: Snapshot | null = null;
  let pending: Snapshot | null = null;
  let running: Promise<boolean> | undefined;
  let requested = false;
  let manual = false;
  let active = true;
  let needsHeight = false;
  let needsCover = false;
  let previewCurrent = false;
  let capturing = false;

  function dirty() {
    return active && (needsFirstPatch || !!pending || (!!baseline && !sameCanvas(get(), baseline)));
  }

  async function capture(id: string, template: boolean, saved: Snapshot) {
    if (capturing || previewCurrent || !document.getElementById('editor-canvas-frame')) return;
    capturing = true;
    try {
      const { toCanvas } = await import('html-to-image');
      const node = document.getElementById('editor-canvas-frame');
      if (!node || !active || !sameCanvas(get(), saved)) return;
      // Render only the first screen at thumbnail resolution. Do not re-fetch all fonts.
      const height = Math.min(node.clientHeight, 900);
      const canvas = await toCanvas(node, {
        height, canvasWidth: 320, canvasHeight: Math.round(320 * height / node.clientWidth),
        pixelRatio: 1, skipFonts: true, cacheBust: false,
        filter: child => {
          if (!(child instanceof Element)) return true;
          if (child.parentElement === node && child instanceof HTMLElement && child.offsetTop > height) return false;
          return !child.matches('.canvas-grid, .canvas-el-border, .canvas-el-controls, .canvas-handle, .canvas-empty-hint');
        },
      });
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.75));
      if (!blob || !active || !sameCanvas(get(), saved)) return;
      if (template) await templatesEditorApi.uploadTemplateThumbnail(id, blob);
      else await cardsApi.uploadCardThumbnail(id, blob);
      previewCurrent = saved === baseline;
    } catch (error) {
      console.warn('Không cập nhật được ảnh xem trước', error);
    } finally {
      capturing = false;
    }
  }

  async function flush() {
    const template = get().editorMode === 'template';
    let id = template ? get().templateId : get().cardId;
    try {
      rejected = null;
      if (!id && !template) {
        set({ autoSaveStatus: 'saving' });
        const card = await cardsApi.createCard({ title: 'Thiết kế mới' });
        id = card.id as string;
        if (active) {
          const url = new URL(window.location.href);
          if (url.pathname.endsWith('/design') && !url.searchParams.has('id')) {
            url.searchParams.set('id', id);
            window.history.replaceState(window.history.state, '', url);
          }
          set({ cardId: id });
        }
        baseline = null;
        needsFirstPatch = true;
      }
      if (!id) return false;
      do {
        requested = !!pending;
        // Retry the exact snapshot if the previous request may have committed without a response.
        const next: Snapshot = pending ?? departing ?? snapshot(get());
        const patch = buildPatch(next, baseline, template);
        if (patch) {
          if (needsHeight) patch.settings = { ...patch.settings, canvasHeight: next.canvasHeight };
          if (needsCover) patch.coverPage = next.coverPageProps;
          pending = next;
          if (active) set({ autoSaveStatus: 'saving' });
          await (template ? templatesEditorApi : cardsApi).patchCanvas(id, patch);
          needsFirstPatch = false;
          pending = null;
          previewCurrent = false;
          needsHeight = needsCover = false;
        }
        if (!baseline || !sameCanvas(next, baseline)) baseline = next;
      } while (active
        ? dirty() && (manual || requested)
        : departing && !sameCanvas(departing, baseline));

      if (!active) return false;

      if (manual && baseline) void capture(id, template, baseline);
      set({ autoSaveStatus: dirty() ? 'dirty' : 'saved' });
      return true;
    } catch (error) {
      if (active) {
        const code = isAxiosError(error) ? error.response?.status : undefined;
        // A rejected patch cannot have committed. Allow undo or a smaller edit to replace it.
        if (code && [400, 403, 404, 409, 413, 422].includes(code)) {
          rejected = pending;
          pending = null;
        }
        console.error('Không lưu được thiết kế', code ?? 'network');
        set({ autoSaveStatus: code === 413 ? 'tooLarge' : rejected ? 'rejected' : 'error' });
      }
      return false;
    } finally {
      manual = false;
    }
  }

  return {
    ready(missingHeight = false, missingCover = false) {
      baseline = snapshot(get());
      needsHeight = missingHeight;
      needsCover = missingCover;
    },
    dispose() {
      // The store will be reused for the next document while this request is in flight.
      // Finish queued edits from a frozen snapshot without touching the new document.
      if (running) departing = snapshot(get());
      active = false;
    },
    dirty,
    save(explicit = false) {
      if (!active || get().isLoadingEditor || get().loadFailed) return Promise.resolve(false);
      // A rejected snapshot must change before a timer or visibility event can retry it.
      if (!explicit && rejected && sameCanvas(get(), rejected)) return Promise.resolve(false);
      if (!explicit && !dirty() && !running) return Promise.resolve(true);
      requested = true;
      manual ||= explicit;
      running ??= flush().finally(() => { running = undefined; });
      return running;
    },
  };
}
