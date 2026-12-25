import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CanvasElement } from '../types/editor.types';

interface Gesture {
  preview: (x: number, y: number) => void;
  finish: (moved: boolean) => void;
  cancel: () => void;
}

// One pointer owns a gesture. Ignore tiny movements from a tap or double click.
// Cancel without committing when the browser takes over scrolling or loses focus.
export function useCanvasGesture() {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return (event: ReactPointerEvent, gesture: Gesture) => {
    if (!event.isPrimary || event.button !== 0 || stop.current) return;
    event.preventDefault();
    event.stopPropagation();
    const { pointerId, clientX, clientY, currentTarget } = event;
    const threshold = event.pointerType === 'touch' ? 7 : 3;
    let moved = false;
    let frame = 0;

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!moved && Math.hypot(e.clientX - clientX, e.clientY - clientY) < threshold) return;
      // Capture after crossing the drag threshold. Simple clicks and double-clicks
      // must still reach the text node, and a cancelled drag must not click the canvas.
      if (!moved && currentTarget.isConnected && e.buttons) currentTarget.setPointerCapture(pointerId);
      moved = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => gesture.preview(e.clientX, e.clientY));
    };
    const clear = () => {
      cancelAnimationFrame(frame);
      stop.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', onKey, true);
    };
    const cancel = () => {
      clear();
      gesture.cancel();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) cancel();
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      clear();
      if (moved) gesture.preview(e.clientX, e.clientY);
      gesture.finish(moved);
    };
    stop.current = cancel;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', onKey, true);
  };
}

export const handles = ['tl', 'tr', 'bl', 'br', 'tm', 'bm', 'ml', 'mr'] as const;
export type ResizeHandle = typeof handles[number];

export function resizeFromHandle(el: CanvasElement, handle: ResizeHandle, dx: number, dy: number) {
  const radians = el.rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const horizontal = handle.includes('r') ? 1 : handle.includes('l') ? -1 : 0;
  const vertical = handle.includes('b') ? 1 : handle.includes('t') ? -1 : 0;
  const changeW = horizontal * (dx * cos + dy * sin);
  const changeH = vertical * (dy * cos - dx * sin);
  let width = horizontal ? Math.max(Math.min(el.width, 15), el.width + changeW) : el.width;
  let height = vertical ? Math.max(Math.min(el.height, 15), el.height + changeH) : el.height;
  if (el.imageProps?.lockAspectRatio && el.width > 0 && el.height > 0) {
    // Project onto the handle's direction so dragging inward on one axis can shrink a photo.
    const w = horizontal ? el.width : 0;
    const h = vertical ? el.height : 0;
    const factor = Math.max(Math.min(1, 15 / Math.min(el.width, el.height)),
      1 + (w * changeW + h * changeH) / (w * w + h * h));
    width = el.width * factor;
    height = el.height * factor;
  }
  // The opposing handle stays fixed, including for rotated elements.
  const wx = horizontal * (width - el.width) / 2;
  const hy = vertical * (height - el.height) / 2;
  return {
    ...el, width, height,
    x: el.x + (el.width - width) / 2 + wx * cos - hy * sin,
    y: el.y + (el.height - height) / 2 + wx * sin + hy * cos,
  };
}
