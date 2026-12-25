import { toast } from 'sonner';
import { useEditorStore } from '../store/editorStore';
import type { CanvasElement } from '../types/editor.types';

const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export function watchEditorKeys() {
  let copied: CanvasElement | undefined;
  let offset = 0;
  let nudging = false;
  const finishNudge = () => {
    if (!nudging) return;
    nudging = false;
    useEditorStore.getState().pushHistory();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (directions[event.key]) finishNudge();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented || event.altKey) return;
    const state = useEditorStore.getState();
    const target = event.target;
    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    if (state.cropElementId || state.aiModalState || document.querySelector('[aria-modal="true"]')) return;
    if (modifier && key === 's') {
      event.preventDefault();
      if (!event.repeat) {
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) target.blur();
        finishNudge();
        void state.saveNow(true);
      }
      return;
    }
    if (target instanceof HTMLElement &&
        (target.matches('input, textarea, select') || target.isContentEditable)) return;
    if (!directions[event.key]) finishNudge();
    if (key === 'escape') {
      state.selectElement(null);
      return;
    }
    if (modifier && ['z', 'y', '=', '+', '-', '0'].includes(key)) {
      event.preventDefault();
      if (key === 'z' || key === 'y') {
        if (key === 'y' || event.shiftKey) state.redo();
        else state.undo();
      } else state.setZoom(key === '0' ? 100 : state.zoom + (key === '-' ? -10 : 10));
      return;
    }
    if (state.currentPage !== 'main') return;
    if (modifier && key === 'v' && copied) {
      event.preventDefault();
      if (!event.repeat) state.pasteElement(copied, offset += 20);
      return;
    }
    const selected = state.selectedElement;
    if (!selected) return;
    if (modifier && key === 'c' && !window.getSelection()?.toString()) {
      event.preventDefault();
      copied = selected;
      offset = 0;
      if (!event.repeat) toast.success('Đã sao chép phần tử', { duration: 1200 });
    } else if (modifier && key === 'd') {
      event.preventDefault();
      if (!event.repeat) state.duplicateElement(selected.id);
    } else if (!modifier && (key === 'delete' || key === 'backspace')) {
      event.preventDefault();
      if (!event.repeat) state.deleteElement(selected.id);
    } else if (!modifier && directions[event.key] && !selected.isLocked) {
      event.preventDefault();
      const [x, y] = directions[event.key];
      const step = event.shiftKey ? 10 : 1;
      state.updateElementPosition(selected.id, selected.x + x * step, selected.y + y * step);
      nudging = true;
    }
  };
  // Normal copy and cut actions in text fields supersede the canvas clipboard.
  const forgetCopy = () => { copied = undefined; };
  window.addEventListener('copy', forgetCopy);
  window.addEventListener('cut', forgetCopy);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', finishNudge);
  window.addEventListener('pointerdown', finishNudge, true);
  return () => {
    window.removeEventListener('copy', forgetCopy);
    window.removeEventListener('cut', forgetCopy);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', finishNudge);
    window.removeEventListener('pointerdown', finishNudge, true);
  };
}
