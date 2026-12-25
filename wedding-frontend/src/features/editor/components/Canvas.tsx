import { CoverPageRightPanel } from './RightPanels/CoverPageRightPanel';
import { MobileBottomSheet } from './MobileBottomSheet';
import { handles, resizeFromHandle, useCanvasGesture, type ResizeHandle } from './canvasGestures';
import { NumberField } from './NumberField';
import { CanvasImageBackground } from './CanvasImageBackground';
// ============================================================
// MAIN CANVAS COMPONENT
// ============================================================

import { useShallow } from 'zustand/react/shallow';
import { memo, useRef, useLayoutEffect, useCallback, useEffect, useMemo, useState } from 'react';
import '../styles/Canvas.css';
import { useEditorStore } from '../store/editorStore';
import { DEFAULT_ANIMATION_PROPS } from '../store/editorStore';
import type { CanvasElement } from '../types/editor.types';
import { TextEditorElement } from './TextEditorElement';
import { ImageEditorElement } from './ImageEditorElement';
import { ShapeEditorElement } from './ShapeEditorElement';
import { CountdownEditorElement } from './Widgets/CountdownEditorElement';
import { MapEditorElement } from './Widgets/MapEditorElement';
import { QrGiftBoxEditorElement } from './Widgets/QrGiftBoxEditorElement';
import { CalendarEditorElement } from './Widgets/CalendarEditorElement';
import { AlbumEditorElement } from './Widgets/AlbumEditorElement';
import { FormEditorElement } from './Widgets/FormEditorElement';
import { ButtonEditorElement } from './Widgets/ButtonEditorElement';
import { CoverPagePreview } from './CoverPagePreview';

// ── SVG Icons ─────────────────────────────────────────────
const GridIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
  </svg>
);

const CopyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
  </svg>
);
const LayerUpIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="17 11 12 6 7 11" /><polyline points="17 18 12 13 7 18" />
  </svg>
);
const LayerDownIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="7 13 12 18 17 13" /><polyline points="7 6 12 11 17 6" />
  </svg>
);
const LockIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" />
  </svg>
);
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
const MinusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
const FitIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
  </svg>
);

// ── Draggable Element ──────────────────────────────────────
interface DraggableElementProps {
  isSelected: boolean;
  animationPreviewTick: number;
  element: CanvasElement;
  zoom: number;
}

// Selection tools live outside the clipped, scaled artwork. Their hit areas stay
// the same size at every zoom and other elements cannot cover the controls.
function SelectionTools({ element, scale, frameWidth, onPreview }: {
  element: CanvasElement;
  scale: number;
  frameWidth: number;
  onPreview: (element: CanvasElement | null) => void;
}) {
  const { togglePositionLock, deleteElement, duplicateElement, bringElementForward, sendElementBackward,
    updateElementPosition, updateElementRotation, pushHistory } = useEditorStore.getState();
  const startGesture = useCanvasGesture();
  const outline = useRef<HTMLDivElement>(null);
  const w = element.width * scale;
  const h = element.height * scale;
  const cx = element.x * scale + w / 2;
  const cy = element.y * scale + h / 2;
  const angle = element.rotation * Math.PI / 180;
  const extent = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2;
  const barWidth = Math.min(224, frameWidth);
  const barLeft = Math.max(0, Math.min(frameWidth - barWidth, cx - barWidth / 2));
  const top = cy - extent;
  const barTop = top >= 68 ? top - 66 : (h > 380 ? 16 : cy + extent + 48);

  const transform = (event: React.PointerEvent, handle: ResizeHandle | 'rotate') => {
    const rect = outline.current?.getBoundingClientRect();
    if (!rect) return;
    const { clientX, clientY } = event;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startAngle = Math.atan2(clientY - centerY, clientX - centerX);
    let next = element;
    startGesture(event, {
      preview(x, y) {
        if (handle === 'rotate') {
          const delta = Math.atan2(y - centerY, x - centerX) - startAngle;
          const rotation = (Math.round(element.rotation + delta * 180 / Math.PI) % 360 + 360) % 360;
          next = { ...element, rotation };
        } else {
          next = resizeFromHandle(element, handle, (x - clientX) / scale, (y - clientY) / scale);
        }
        onPreview(next);
      },
      cancel() { onPreview(null); },
      finish(moved) {
        onPreview(null);
        if (!moved) return;
        if (handle === 'rotate') updateElementRotation(element.id, next.rotation);
        else updateElementPosition(element.id, next.x, next.y, { width: next.width, height: next.height });
        pushHistory();
      },
    });
  };

  return (
    <div className="canvas-selection" onClick={event => event.stopPropagation()}>
      <div className="canvas-el-controls" role="group" aria-label="Thao tác với phần tử"
        style={{ top: barTop, left: barLeft, width: barWidth }}>
        <button
          className="canvas-el-ctrl-btn"
          title="Đưa lên trên"
          onClick={(e) => { e.stopPropagation(); bringElementForward(element.id); }}
        >
          <LayerUpIcon />
        </button>
        <button
          className="canvas-el-ctrl-btn"
          title="Đưa xuống dưới"
          onClick={(e) => { e.stopPropagation(); sendElementBackward(element.id); }}
        >
          <LayerDownIcon />
        </button>

        <button
          className="canvas-el-ctrl-btn"
          title={element.isLocked ? 'Mở khóa vị trí' : 'Khóa vị trí'}
          aria-pressed={!!element.isLocked}
          style={element.isLocked ? { color: 'var(--ed-primary, #be123c)' } : undefined}
          onClick={(e) => { e.stopPropagation(); togglePositionLock(element.id); }}
        >
          <LockIcon />
        </button>
        <button
          className="canvas-el-ctrl-btn"
          title="Nhân bản (Ctrl+D)"
          onClick={(e) => { e.stopPropagation(); duplicateElement(element.id); }}
        >
          <CopyIcon />
        </button>
        <button
          className="canvas-el-ctrl-btn danger"
          title="Xóa"
          onClick={(e) => { e.stopPropagation(); deleteElement(element.id); }}
        >
          <TrashIcon />
        </button>
      </div>
      {!element.isLocked && (
        <div ref={outline} className="canvas-selection-box" style={{
          left: element.x * scale, top: element.y * scale, width: w, height: h,
          transform: 'rotate(' + element.rotation + 'deg)',
        }}>
          {handles.map(handle => {
            if (handle.startsWith('m') && h < 66) return null;
            if (handle.endsWith('m') && w < 66) return null;
            return <div key={handle} className={'canvas-handle ' + handle}
              onPointerDown={event => transform(event, handle)} />;
          })}
          <div className="canvas-handle rotate" title="Xoay" onPointerDown={event => transform(event, 'rotate')} />
        </div>
      )}
    </div>
  );
}

const DraggableElement = memo(function DraggableElement({ element, zoom, animationPreviewTick, isSelected }: DraggableElementProps) {
  const { selectElement, updateElementPosition, pushHistory } = useEditorStore.getState();
  const startGesture = useCanvasGesture();
  const observerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<HTMLDivElement>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const ap = element.animationProps ?? DEFAULT_ANIMATION_PROPS;

  // ── Preview Trigger ──────────────────────────────────────
  useEffect(() => {
    if (animationPreviewTick > 0) {
      setIsPreviewing(true);
      const timer = setTimeout(() => setIsPreviewing(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [animationPreviewTick]);

  // ── Loop animation CSS class ─────────────────────────────
  const loopClass = useMemo(() => {
    if (!isPreviewing) return ''; // Only play loop in editor when previewing
    if (!ap.loopEnabled || ap.loopEffect === 'none') return '';
    switch (ap.loopEffect) {
      case 'bay-lo-lung': return 'animate-bay-lo-lung';
      case 'nay': return 'animate-nay';
      case 'nhap-nhay': return 'animate-nhap-nhay';
      case 'xoay-tron': return 'animate-xoay-tron';
      case 'lac': return 'animate-lac';
      case 'lac-lu': return 'animate-lac-lu';
      case 'lac-lu-nhun-nhay': return 'animate-lac-lu-nhun-nhay';
      default: return '';
    }
  }, [ap.loopEnabled, ap.loopEffect, isPreviewing]);

  // ── Entry animation ──────────────────────────────────────
  useEffect(() => {
    const el = animRef.current;
    if (!el || !ap.entryEnabled || ap.entryEffect === 'none') return;

    if (isPreviewing) {
      el.style.animationDuration = `${ap.entryDuration}s`;
      el.style.animationDelay = `0s`; // Instant preview without delay
      el.style.animationTimingFunction = ap.entryEasing;
      el.classList.remove('animate__animated', `animate__${ap.entryEffect}`);
      void el.offsetHeight; // reflow
      el.classList.add('animate__animated', `animate__${ap.entryEffect}`);
    } else {
      el.classList.remove('animate__animated', `animate__${ap.entryEffect}`);
    }
  }, [ap.entryEnabled, ap.entryEffect, ap.entryDuration, ap.entryEasing, isPreviewing]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button, a, input, textarea, [contenteditable=true]')) return;
    if (!event.isPrimary || event.button !== 0) return;
    const node = observerRef.current;
    if (!node) return;
    if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) {
      document.activeElement.blur();
    }
    const { clientX, clientY } = event;
    const scale = zoom / 100;
    let dx = 0;
    let dy = 0;
    const reset = () => {
      node.style.translate = '';
      node.classList.remove('canvas-moving');
    };
    startGesture(event, {
      preview(x, y) {
        if (element.isLocked) return;
        dx = (x - clientX) / scale;
        dy = (y - clientY) / scale;
        node.classList.add('canvas-moving');
        node.style.translate = dx + 'px ' + dy + 'px';
      },
      cancel: reset,
      finish() {
        reset();
        if (dx || dy) {
          updateElementPosition(element.id, element.x + dx, element.y + dy);
          pushHistory();
        }
        selectElement(element.id);
      },
    });
  };

  const entryWrapperStyle: React.CSSProperties = {
    position: 'absolute',
    left: element.x,
    top: element.y,
    width: element.width,
    height: element.height,
    zIndex: element.zIndex,
    pointerEvents: 'none',
  };

  const innerWrapperStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    pointerEvents: 'auto',
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
    // Loop animation CSS variables
    ...(ap.loopEnabled && ap.loopEffect !== 'none' ? {
      '--anim-dur': `${ap.loopDuration}s`,
      '--anim-delay': `${ap.loopDelay}s`,
    } as React.CSSProperties : {}),
  };

  return (
    <div
      ref={observerRef}
      style={entryWrapperStyle}
    >
      <div
        ref={animRef}
        className={`canvas-element-entry`}
        style={{ width: '100%', height: '100%', opacity: undefined }}
      >
        <div
          className={`canvas-element ${isSelected ? 'selected' : ''} ${loopClass}`}
          style={innerWrapperStyle}
          onPointerDown={handlePointerDown}
          data-element-id={element.id}
          data-locked={!!element.isLocked}
        >
          {/* Selection border overlay */}
          <div className="canvas-el-border" />

          {/* ── Delegate content rendering by type ── */}
          {element.type === 'text' && (
            <TextEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'image' && (
            <ImageEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'shape' && (
            <ShapeEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'countdown' && (
            <CountdownEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'map' && (
            <MapEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'qr_code' && (
            <QrGiftBoxEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'calendar' && (
            <CalendarEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'album' && (
            <AlbumEditorElement element={element} zoom={zoom} isSelected={isSelected} />
          )}
          {element.type === 'form' && (
            <FormEditorElement element={element} zoom={zoom} />
          )}
          {element.type === 'button_contact' && (
            <ButtonEditorElement element={element} zoom={zoom} />
          )}

        </div>
      </div>
    </div>
  );
});

// ── Main Canvas ────────────────────────────────────────────
export function MainCanvas() {
  const {
    currentPage,
    elements, selectedId, animationPreviewTick,
    zoom,
    setZoom,
    showGrid,
    toggleGrid,
    canvasHeight, canvasWidth,
    setCanvasSize,
    selectElement,

    addImageElement,
    canvasBackground,
  } = useEditorStore(useShallow(state => ({
    selectedId: state.selectedElement?.id, animationPreviewTick: state.animationPreviewTick,
    currentPage: state.currentPage, elements: state.elements, zoom: state.zoom, setZoom: state.setZoom,
    showGrid: state.showGrid, toggleGrid: state.toggleGrid, canvasHeight: state.canvasHeight, canvasWidth: state.canvasWidth,
    setCanvasSize: state.setCanvasSize, selectElement: state.selectElement, addImageElement: state.addImageElement, canvasBackground: state.canvasBackground,
  })));
  const canvasRef = useRef<HTMLDivElement>(null!);
  const [editingCover, setEditingCover] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const mainScroll = useRef(0);
  useLayoutEffect(() => {
    const node = workspace.current;
    if (!node) return;
    node.scrollTop = currentPage === 'main' ? mainScroll.current : 0;
    return () => { if (currentPage === 'main') mainScroll.current = node.scrollTop; };
  }, [currentPage]);
  const [draft, setDraft] = useState<CanvasElement | null>(null);
  const [draftHeight, setDraftHeight] = useState<number | null>(null);
  const startHeightGesture = useCanvasGesture();
  const selected = selectedId ? elements.find(el => el.id === selectedId) : null;
  const preview = draft && draft.id === selectedId ? draft : null;
  const scale = zoom / 100;
  const width = currentPage === 'cover' ? 500 : canvasWidth;
  const height = currentPage === 'cover' ? 900 : draftHeight ?? canvasHeight;
  const pushHistory = useEditorStore(state => state.pushHistory);

  const fitWidth = useCallback(() => {
    const node = workspace.current;
    if (!node) return 100;
    const style = getComputedStyle(node);
    const available = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return Math.max(25, Math.min(100, Math.floor(available * 100 / width)));
  }, [width]);
  useLayoutEffect(() => {
    const node = workspace.current;
    if (!node) return;
    let lastFit = fitWidth();
    setZoom(lastFit);
    const observer = new ResizeObserver(() => {
      const nextFit = fitWidth();
      // Follow the viewport while fitted. Respect an explicit zoom level.
      if (nextFit !== lastFit && useEditorStore.getState().zoom === lastFit) setZoom(nextFit);
      lastFit = nextFit;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [fitWidth, setZoom]);

  const previousZoom = useRef(zoom);
  useLayoutEffect(() => {
    const node = workspace.current;
    const before = previousZoom.current;
    previousZoom.current = zoom;
    if (!node || zoom === before) return;
    // Preserve the area being edited when zooming a long invitation.
    if (node.scrollTop > 0) node.scrollTop = (node.scrollTop + node.clientHeight / 2) * zoom / before - node.clientHeight / 2;
    node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
  }, [zoom]);

  const commitHeight = (value: number) => {
    setCanvasSize(canvasWidth, value);
    pushHistory();
  };
  const handleHeightDrag = (event: React.PointerEvent) => {
    const startY = event.clientY;
    let next = canvasHeight;
    startHeightGesture(event, {
      preview(_, y) {
        next = Math.max(200, Math.round(canvasHeight + (y - startY) / scale));
        setDraftHeight(next);
      },
      finish(moved) {
        setDraftHeight(null);
        if (moved) commitHeight(next);
      },
      cancel() { setDraftHeight(null); },
    });
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const rect = canvasRef.current?.getBoundingClientRect();
      const x = rect ? (e.clientX - rect.left) / scale - 120 : 50;
      const y = rect ? (e.clientY - rect.top) / scale - 150 : 50;
      void useEditorStore.getState().uploadImages(Array.from(files), (url, file) => {
        addImageElement(url, file.name, x, y);
      });
    } else {
      // Drop image thumbnail from LeftToolbar
      const src = e.dataTransfer.getData('text/plain');
      const name = e.dataTransfer.getData('image-name') || 'Hình ảnh';
      if (src && !/^(data|blob):/i.test(src.trim())) {
        let posX = 50;
        let posY = 50;
        if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          posX = (e.clientX - rect.left) / scale - 120;
          posY = (e.clientY - rect.top) / scale - 150;
        }
        addImageElement(src, name, posX, posY);
      }
    }
  }, [scale, addImageElement]);


  return (
    <div className="editor-canvas-area">
      {/* Top-left Canvas Controls */}
      <div className="canvas-controls-top">
        {currentPage === 'cover' ? (
          <button className="canvas-ctrl-btn cover-edit-mobile" onClick={() => setEditingCover(true)}>Sửa trang mở đầu</button>
        ) : <button
          id="btn-toggle-grid"
          aria-pressed={showGrid}
          className={`canvas-ctrl-btn ${showGrid ? 'active' : ''}`}
          onClick={toggleGrid}
          title="Bật/Tắt lưới"
        >
          <GridIcon />
          Lưới
        </button>}
      </div>
      <MobileBottomSheet title="Trang mở đầu" isOpen={currentPage === 'cover' && editingCover} onClose={() => setEditingCover(false)}>
        <CoverPageRightPanel />
      </MobileBottomSheet>

      {/* Canvas Workspace */}
      <div
        ref={workspace}
        className="canvas-workspace"
        onClick={() => selectElement(null)}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}>
          <defs>
            <clipPath id="clip-heart" clipPathUnits="objectBoundingBox">
              <path d="M 0.5, 0.9 C 0.4, 0.8 0.0, 0.6 0.0, 0.35 C 0.0, 0.15 0.15, 0.0 0.35, 0.0 C 0.45, 0.0 0.5, 0.05 0.5, 0.1 C 0.5, 0.05 0.55, 0.0 0.65, 0.0 C 0.85, 0.0 1.0, 0.15 1.0, 0.35 C 1.0, 0.6 0.6, 0.8 0.5, 0.9 Z" />
            </clipPath>
            <clipPath id="clip-star" clipPathUnits="objectBoundingBox">
              <path d="M 0.5,0.0 L 0.64,0.36 L 1.0,0.36 L 0.71,0.58 L 0.82,0.95 L 0.5,0.73 L 0.18,0.95 L 0.29,0.58 L 0.0,0.36 L 0.36,0.36 Z" />
            </clipPath>
          </defs>
        </svg>

        <div className="canvas-scale-wrapper" style={{ width: width * scale }}>
          <div className="canvas-stage" style={{ height: height * scale }}>
            {currentPage === 'cover' ? (
              <div className="canvas-frame" style={{ width, height, transform: 'scale(' + scale + ')', borderRadius: 12 }}
                onClick={event => event.stopPropagation()}>
                <CoverPagePreview onOpen={() => useEditorStore.getState().setCurrentPage('main')} />
              </div>
            ) : (
            <div
              id="editor-canvas-frame"
              className="canvas-frame"
              ref={canvasRef}
              style={{
                width, height, transform: 'scale(' + scale + ')',
                margin: 0,
                ...(canvasBackground.type === 'solid' && { backgroundColor: canvasBackground.color }),
                ...(canvasBackground.type === 'gradient' && { backgroundImage: `linear-gradient(${canvasBackground.gradientAngle}deg, ${canvasBackground.gradientFrom}, ${canvasBackground.gradientTo})` }),
                ...(canvasBackground.type === 'image' && { backgroundColor: '#fff' }),
              }}
              onClick={event => {
                if ((event.target as Element).closest('[data-element-id]')) event.stopPropagation();
              }}
            >
              <CanvasImageBackground background={canvasBackground} />
              {/* Grid overlay */}
              {showGrid && <div className="canvas-grid" />}

              {/* ── Element list – dispatched by type ── */}
              {elements.map((el) => (
                <DraggableElement key={el.id} element={preview?.id === el.id ? preview : el} zoom={zoom}
                  isSelected={selectedId === el.id} animationPreviewTick={animationPreviewTick} />
              ))}

              {/* Empty state hint */}
              {elements.length === 0 && (
                <div className="canvas-empty-hint">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                </svg>
                <p>Chọn công cụ ở bên trái để bắt đầu thiết kế</p>
              </div>
            )}

            </div>
            )}
          </div>
          {currentPage === 'main' && <>
            {selected && <SelectionTools key={selected.id} element={preview ?? selected} scale={scale}
              frameWidth={width * scale} onPreview={setDraft} />}
            <div className="canvas-bottom-resize-area" style={{ top: height * scale }}
              onPointerDown={handleHeightDrag} onClick={event => event.stopPropagation()}>
              <div className="canvas-bottom-resize-line" />
            </div>
            <div className="canvas-height-pill" onClick={event => event.stopPropagation()}>
              <button className="canvas-height-pill-btn" aria-label="Giảm chiều cao thiệp"
                disabled={canvasHeight <= 200} onClick={() => commitHeight(Math.max(200, canvasHeight - 10))}>
                <MinusIcon />
              </button>
              <NumberField className="canvas-height-pill-input" label="Chiều cao thiệp"
                value={height} min={200} onCommit={commitHeight} />
              <span style={{ fontSize: 12, color: 'var(--ed-text-secondary)' }}>px</span>
              <button className="canvas-height-pill-btn" aria-label="Tăng chiều cao thiệp"
                onClick={() => commitHeight(canvasHeight + 10)}>
                <PlusIcon />
              </button>
            </div>
          </>}
        </div>
      </div>

      {/* Zoom Controls – bottom right */}
      <div className="canvas-zoom-controls">
        <button disabled={zoom >= 200} id="btn-zoom-in" className="canvas-zoom-btn" onClick={() => setZoom(zoom + 10)} title="Phóng to">
          <PlusIcon />
        </button>
        <div className="canvas-zoom-display">{zoom}%</div>
        <button disabled={zoom <= 25} id="btn-zoom-out" className="canvas-zoom-btn" onClick={() => setZoom(zoom - 10)} title="Thu nhỏ">
          <MinusIcon />
        </button>
        <button id="btn-zoom-fit" className="canvas-zoom-btn" onClick={() => setZoom(fitWidth())} title="Vừa màn hình" style={{ marginTop: 2 }}>
          <FitIcon />
        </button>
      </div>
    </div>
  );
}
