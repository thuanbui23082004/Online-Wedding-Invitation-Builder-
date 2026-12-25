import { newId as newBlockId } from '../../../lib/uuid';
// ============================================================
// EDITOR STORE - Zustand state management for the editor
// ============================================================

import { toast } from 'sonner';
import { create } from 'zustand';
import { sameCanvas, snapshot, type Snapshot } from './canvasPatch';
import { createSaveSession } from './saveSession';
import type {
  EditorState,
  ToolType,
  CanvasElement,
  TextProperties,
  ImageProperties,
  ShapeType,
  ShapeProperties,
  UploadedImage,
  MusicProperties,
  ImageCropData,
  BackgroundProperties,
  AnimationProperties,
} from '../types/editor.types';
import { assetsApi } from '../../../api/assetsApi';
import { cardsApi } from '../../../api/cardsApi';
import { templatesEditorApi } from '../../../api/templatesEditorApi';


// ── Default property sets ────────────────────────────────
export const DEFAULT_ANIMATION_PROPS: AnimationProperties = {
  entryEnabled: false,
  entryEffect: 'none',
  entryDuration: 1.0,
  entryDelay: 0,
  entryEasing: 'ease',
  loopEnabled: false,
  loopEffect: 'none',
  loopDuration: 2,
  loopDelay: 0,
};
const DEFAULT_TEXT_PROPS: TextProperties = {
  content: 'Nội dung',
  fontFamily: 'Playfair Display',
  fontSize: 26,
  fontWeight: 'normal',
  fontStyle: 'normal',
  textDecoration: 'none',
  textAlign: 'center',
  color: '#1a1a2e',
  backgroundColor: 'transparent',
  opacity: 1,
  paddingTop: 12,
  paddingRight: 16,
  paddingBottom: 12,
  paddingLeft: 16,
  borderWidth: 0,
  borderStyle: 'solid',
  borderColor: '#e0c4a8',
  borderRadius: 4,
  shadowX: 0,
  shadowY: 0,
  shadowBlur: 0,
  shadowColor: 'rgba(0,0,0,0.3)',
  letterSpacing: 0,
  lineHeight: 1.5,
  textCurve: 0,
};

const DEFAULT_IMAGE_PROPS: ImageProperties = {
  src: '',
  alt: 'Hình ảnh',
  opacity: 1,
  isFlippedX: false,
  isFlippedY: false,
  lockAspectRatio: true,
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  borderWidth: 0,
  borderColor: '#e0c4a8',
  borderRadius: 0,
  borderStyle: 'none',
  shadowX: 0,
  shadowY: 4,
  shadowBlur: 12,
  shadowColor: 'rgba(0,0,0,0.0)',
  objectFit: 'cover',
  frameType: 'none',
};

const DEFAULT_SHAPE_PROPS: ShapeProperties = {
  shapeType: 'rectangle',
  fillType: 'solid',
  fillColor: '#1a1a2e',
  gradientFrom: '#1a1a2e',
  gradientTo: '#4f46e5',
  gradientAngle: 90,
  opacity: 1,
  borderStyle: 'solid',
  borderPosition: 'center',
  borderColor: '#000000',
  borderWidth: 0,
  borderRadiusTopLeft: 0,
  borderRadiusTopRight: 0,
  borderRadiusBottomLeft: 0,
  borderRadiusBottomRight: 0,
  borderRadiusLinked: true,
  shadowEnabled: false,
  shadowX: 0,
  shadowY: 4,
  shadowBlur: 10,
  shadowColor: 'rgba(0, 0, 0, 0.2)',
};

const DEFAULT_COUNTDOWN_PROPS: import('../types/editor.types').CountdownContent = {
  targetDate: '2026-08-15',
  targetTime: '18:30',
  direction: 'horizontal',
  language: 'vi',
  spacing: 20,
  font: 'Arial',
  fontSize: 14,
  textColor: '#000000',
  frameColor: '#000000',
  backgroundColor: 'transparent',
  opacity: 1,
  showDays: true,
  showHours: true,
  showMinutes: true,
  showSeconds: true,
  label: { days: 'Ngày', hours: 'Giờ', minutes: 'Phút', seconds: 'Giây' },
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  borderWidth: 0,
  borderColor: '#000000',
  borderRadius: 0,
  borderStyle: 'none',
  shadowX: 0,
  shadowY: 0,
  shadowBlur: 0,
  shadowSpread: 0,
  shadowColor: 'transparent',
};

const DEFAULT_MAP_PROPS: import('../types/editor.types').MapContent = {
  address: '',
  lat: '',
  lng: '',
  language: 'vi',
  zoomLevel: 15,
  opacity: 1,
  align: 'center',
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  borderWidth: 0,
  borderColor: '#000000',
  borderRadius: 8,
  borderStyle: 'none',
  shadowX: 0,
  shadowY: 0,
  shadowBlur: 0,
  shadowSpread: 0,
  shadowColor: 'transparent',
};

const DEFAULT_QR_GIFT_BOX_PROPS: import('../types/editor.types').QrGiftBoxContent = {
  title: "Hộp Quà Yêu Thương",
  subtitle: "Quét QR code để gửi yêu thương trực tiếp tới:",
  iconUrl: null,
  alignment: "center",
  backgroundColor: "transparent",
  opacity: 1,
  popupHeaderBgColor: "#8B2929",
  popupHeaderTextColor: "#FFFFFF",
  popupBgColor: "#EAE0D5",
  popupTextColor: "#4A4A4A",
  accounts: []
};

export const DEFAULT_CALENDAR_PROPS: import('../types/editor.types').CalendarContent = {
  templateId: 1,
  primaryDate: new Date().toISOString().split('T')[0],
  showTwoDates: false,
  secondaryDate: null,
  groomSideLabel: "Nhà trai",
  brideSideLabel: "Nhà gái",
  alignment: "center",
  font: "Arial",
  fontSize: 14,
  textColor: "#1a1a1a",
  backgroundColor: "#ffffff",
  primaryColor: "#f43f5e",
  secondaryColor: "#3b82f6",
  opacity: 1,
  padding: { top: 16, right: 16, bottom: 16, left: 16 },
  border: { width: 1, style: "solid", color: "#e4e4e7", radius: 12 },
  shadow: { x: 0, y: 2, blur: 8, spread: 0, color: "rgba(0,0,0,0.08)" }
};

export const DEFAULT_ALBUM_PROPS: import('../types/editor.types').AlbumContent = {
  images: [],
  showThumbnails: true,
  showNavButtons: true,
  enableFullscreen: true,
  effectType: 'fade',
  delay: 3,
  alignment: 'center',
  backgroundColor: '#ffffff',
  opacity: 1,
  sliderStyle: '3d',
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  border: { width: 0, style: "none", color: "#e4e4e7", radius: 12 },
  shadow: { x: 0, y: 2, blur: 8, spread: 0, color: "rgba(0,0,0,0.08)" }
};

export const DEFAULT_FORM_PROPS: import('../types/editor.types').FormContent = {
  showGuestType: true,
  showAttendance: true,
  alignment: 'center',
  fontFamily: 'Arial',
  fontSize: 14,
  textColor: '#000000',
  backgroundColor: '#f9f9f9',
  inputBorderColor: '#cccccc',
  buttonBgColor: '#000000',
  buttonTextColor: '#ffffff',
  opacity: 1,
  padding: { top: 20, right: 20, bottom: 20, left: 20 },
  border: { width: 1, style: 'solid', color: '#e4e4e7', radius: 12 },
  shadow: { x: 0, y: 4, blur: 12, spread: 0, color: 'rgba(0,0,0,0.1)' }
};

export const DEFAULT_BUTTON_CONTACT_PROPS: import('../types/editor.types').ButtonContactContent = {
  phoneNumber: '0987654321',
  buttonText: 'Liên hệ',
  showIcon: true,
  fontFamily: 'Arial',
  fontSize: 16,
  textColor: '#ffffff',
  backgroundColor: '#f43f5e',
  opacity: 1,
  padding: { top: 12, right: 24, bottom: 12, left: 24 },
  border: { width: 0, style: 'none', color: '#e4e4e7', radius: 24 },
  shadow: { x: 0, y: 4, blur: 12, spread: 0, color: 'rgba(0,0,0,0.1)' }
};

export const DEFAULT_COVER_PAGE_PROPS: import('../types/editor.types').CoverPageProps = {
  enabled: true,
  groomName: 'Van Thuan',
  brideName: 'Anh Truc',
  nameFontSize: 42,
  nameFontFamily: 'Playfair Display',
  date: '23 tháng 8, 2004',
  dateFontSize: 20,
  dateFontFamily: 'Playfair Display',
  bgColor: '#A31D16',
  outerBgColor: '#3C0F0F',
  nameColor: '#F0D497',
  dateColor: '#F0D497',
  buttonLabel: 'Mở thiệp',
  buttonBgColor: '#F0D497',
  buttonTextColor: '#4A1212',
  buttonBorderRadius: 24,
  showPattern: true,
  patternStyle: 'custom',
  patternCustomImage: 'https://res.cloudinary.com/dimrl0w79/image/upload/v1783091497/dearlove/library_elements/njsjlfrf0ctt5rnkg0hv.webp',
  patternOpacity: 36,
  patternColor: '#E74C3C',
  showEffect: true,
  effectType: 'hy',
  effectParticleCount: 30,
  effectColor: '#F0D497',
  effectSpeed: 50,
};

// ── Initial data ──────────────────────────────────────────
export interface StoredCanvasBlock {
  id: string;
  blockType: string;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
  zIndex?: number;
  rotation?: number;
  isLocked?: boolean;
  isVisible?: boolean;
  content?: Record<string, unknown>;
  style?: string | AnimationProperties;
}

// Older invitations may have only a subset of the current style fields.
// Fill missing values before taking the initial snapshot, so they are not resent on every save.
export function decodeCanvasBlock(block: StoredCanvasBlock, index: number): CanvasElement {
  let style = block.style;
  if (typeof style === 'string') {
    try { style = JSON.parse(style); } catch { style = undefined; }
  }
  const base = {
    id: block.id || String(index),
    x: block.posX ?? 0, y: block.posY ?? 0,
    width: block.width ?? 100, height: block.height ?? 100,
    zIndex: block.zIndex ?? 0, rotation: block.rotation ?? 0,
    isLocked: block.isLocked ?? false,
    animationProps: style && typeof style === 'object' && Object.keys(style).length
      ? { ...DEFAULT_ANIMATION_PROPS, ...style } : undefined,
  };
  const content = block.content ?? {};
  switch (block.blockType) {
    case 'image': return { ...base, type: 'image', imageProps: { ...DEFAULT_IMAGE_PROPS, ...content } };
    case 'shape': return { ...base, type: 'shape', shapeProps: { ...DEFAULT_SHAPE_PROPS, ...content } };
    case 'countdown': return { ...base, type: 'countdown', countdownProps: { ...DEFAULT_COUNTDOWN_PROPS, ...content } };
    case 'map': return { ...base, type: 'map', mapProps: { ...DEFAULT_MAP_PROPS, ...content } };
    case 'qr_code': return { ...base, type: 'qr_code', qrGiftBoxProps: { ...DEFAULT_QR_GIFT_BOX_PROPS, ...content } };
    case 'calendar': return { ...base, type: 'calendar', calendarProps: { ...DEFAULT_CALENDAR_PROPS, ...content } };
    case 'album':
    case 'gallery': return { ...base, type: 'album', albumProps: { ...DEFAULT_ALBUM_PROPS, ...content } };
    case 'form':
    case 'rsvp_form': return { ...base, type: 'form', formProps: { ...DEFAULT_FORM_PROPS, ...content } };
    case 'button_contact':
    case 'button': return { ...base, type: 'button_contact',
      buttonContactProps: { ...DEFAULT_BUTTON_CONTACT_PROPS, phoneNumber: '', ...content } };
    default: return { ...base, type: 'text', textProps: { ...DEFAULT_TEXT_PROPS, content: '', ...content } };
  }
}

// ── Actions interface ─────────────────────────────────────
interface EditorActions {
  setActiveTool: (tool: ToolType) => void;
  selectElement: (id: string | null) => void;
  addTextElement: () => void;
  addImageElement: (src: string, name?: string, x?: number, y?: number) => void;
  updateTextProp: <K extends keyof TextProperties>(
    id: string,
    key: K,
    value: TextProperties[K]
  ) => void;
  updateImageProp: <K extends keyof ImageProperties>(
    id: string,
    key: K,
    value: ImageProperties[K]
  ) => void;
  updateImageProps: (
    id: string,
    props: Partial<ImageProperties>
  ) => void;
  addShapeElement: (shapeType: ShapeType) => void;
  updateShapeProp: <K extends keyof ShapeProperties>(
    id: string,
    key: K,
    value: ShapeProperties[K]
  ) => void;
  updateShapeProps: (
    id: string,
    props: Partial<ShapeProperties>
  ) => void;
  addCountdownElement: (x?: number, y?: number) => void;
  updateCountdownProps: (
    id: string,
    props: Partial<import('../types/editor.types').CountdownContent>
  ) => void;
  addMapElement: (x?: number, y?: number) => void;
  addQrCodeElement: (x?: number, y?: number) => void;
  updateMapProps: (
    id: string,
    props: Partial<import('../types/editor.types').MapContent>
  ) => void;
  updateQrGiftBoxProps: (
    id: string,
    props: Partial<import('../types/editor.types').QrGiftBoxContent>
  ) => void;
  addCalendarElement: (x?: number, y?: number) => void;
  updateCalendarProps: (
    id: string,
    props: Partial<import('../types/editor.types').CalendarContent>
  ) => void;
  addAlbumElement: (x?: number, y?: number) => void;
  updateAlbumProps: (
    id: string,
    props: Partial<import('../types/editor.types').AlbumContent>
  ) => void;
  addFormElement: (x?: number, y?: number) => void;
  updateFormProps: (
    id: string,
    props: Partial<import('../types/editor.types').FormContent>
  ) => void;
  addButtonContactElement: (x?: number, y?: number) => void;
  updateButtonContactProps: (
    id: string,
    props: Partial<import('../types/editor.types').ButtonContactContent>
  ) => void;
  updateAnimationProps: (id: string, props: Partial<AnimationProperties>) => void;
  applyGlobalAnimation: (presetId: string, preset: (index: number) => Partial<AnimationProperties>) => void;
  triggerAnimationPreview: () => void;
  togglePositionLock: (id: string) => void;
  updateElementPosition: (id: string, x: number, y: number, size?: {width: number; height: number}) => void;
  updateElementSize: (id: string, width: number, height: number) => void;
  updateElementRotation: (id: string, rotation: number) => void;
  deleteElement: (id: string) => void;
  duplicateElement: (id: string) => void;
  pasteElement: (source: CanvasElement, offset?: number) => void;
  setZoom: (zoom: number) => void;
  setCanvasSize: (width: number, height: number) => void;
  toggleGrid: () => void;
  setActiveRightTab: (tab: 'settings' | 'effects') => void;
  toggleAIColorPanel: () => void;
  addUploadedImage: (img: UploadedImage) => void;
  removeUploadedImage: (id: string) => void;
  addUploadedMusic: (music: MusicProperties) => void;
  removeUploadedMusic: (id: string) => void;
  setMusic: (music: MusicProperties | null) => void;
  undo: () => void;
  redo: () => void;
  pushHistory: () => void;
  bringElementForward: (id: string) => void;
  sendElementBackward: (id: string) => void;
  bringElementToFront: (id: string) => void;
  sendElementToBack: (id: string) => void;
  alignElementToPage: (id: string, align: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'middle') => void;
  addImageElementWithFrame: (frameType: string) => void;
  setCropElementId: (id: string | null) => void;
  setAiModalState: (state: import('../types/editor.types').AIModalState | null) => void;
  updateElementCrop: (id: string, cropData: ImageCropData, newWidth: number, newHeight: number) => void;
  updateCanvasBackground: (props: Partial<BackgroundProperties>) => void;
  addRecentColor: (color: string) => void;
  fetchUploadedAssets: () => Promise<void>;
  applyAIImage: (src: string) => Promise<void>;
  uploadImages: (files: File[], apply: (url: string, file: File) => void) => Promise<void>;
  saveNow: (explicit?: boolean) => Promise<boolean>;
  hasUnsavedChanges: () => boolean;
  loadCardData: (cardId: string) => Promise<void>;
  loadTemplateData: (templateId: string) => Promise<void>;

  // Settings
  setAutoScroll: (enabled: boolean) => void;
  setAutoScrollSpeed: (speed: number) => void;

  // Pages
  setCurrentPage: (page: 'main' | 'cover') => void;
  updateCoverPageProps: (props: Partial<import('../types/editor.types').CoverPageProps>) => void;
  resetEditorToBlank: () => void;
}


// ── Initial data ──────────────────────────────────────────
const INITIAL_BACKGROUND: BackgroundProperties = {
  type: 'solid',
  color: '#ffffff',
  gradientFrom: '#ffffff',
  gradientTo: '#000000',
  gradientAngle: 90,
  imageSrc: '',
  imageOpacity: 1,
};

const INITIAL_CANVAS: Snapshot = {
  coverPageProps: DEFAULT_COVER_PAGE_PROPS,
  elements: [],
  canvasWidth: 500, // desktop-first, user can switch
  canvasHeight: 2000,
  music: null,
  canvasBackground: INITIAL_BACKGROUND,
  autoScroll: false,
  autoScrollSpeed: 50,
};

const INITIAL_STATE: EditorState = {
  ...INITIAL_CANVAS,
  currentPage: 'main',
  activeTool: 'text',
  selectedElement: null,
  uploadedImages: [],
  uploadedMusics: [],
  zoom: 100,
  showGrid: false,
  cropElementId: null,
  aiModalState: null,
  aiColors: [
    { id: 'c1', hex: '#8B1A1A', label: 'Deep Red' },
    { id: 'c2', hex: '#C0392B', label: 'Crimson' },
    { id: 'c3', hex: '#E74C3C', label: 'Red' },
    { id: 'c4', hex: '#4A235A', label: 'Deep Purple' },
    { id: 'c5', hex: '#884EA0', label: 'Purple' },
    { id: 'c6', hex: '#2E4057', label: 'Navy' },
    { id: 'c7', hex: '#1A8F5D', label: 'Emerald' },
    { id: 'c8', hex: '#F4D03F', label: 'Gold' },
  ],
  activeRightTab: 'settings',
  showAIColorPanel: true,
  history: [INITIAL_CANVAS],
  historyIndex: 0,
  recentColors: [],
  animationPreviewTick: 0,
  activeGlobalAnimationPreset: null,
  cardId: null,
  autoSaveStatus: 'idle',
  loadFailed: false,
  pendingUploads: 0,
  editorMode: 'card' as const,
  templateId: null,
  isLoadingEditor: false,
};

// ── Store ─────────────────────────────────────────────────
const getViewportCenterY = (zoom: number, canvasHeight: number): number => {
  const workspace = document.querySelector('.canvas-workspace');
  const canvasEl = document.getElementById('editor-canvas-frame');
  if (workspace && canvasEl) {
    const scale = zoom / 100;
    const workspaceRect = workspace.getBoundingClientRect();
    const canvasRect = canvasEl.getBoundingClientRect();

    const visibleCenterY = workspaceRect.top + workspaceRect.height / 2;
    const offsetInCanvas = (visibleCenterY - canvasRect.top) / scale;

    return Math.max(50, Math.min(offsetInCanvas, canvasHeight - 50));
  }
  return 200;
};

export const useEditorStore = create<EditorState & EditorActions>((set, get) => {
  let session: ReturnType<typeof createSaveSession>;
  function startSession() {
    session?.dispose();
    session = createSaveSession(get, set);
    return session;
  }
  startSession();

  return {
  ...INITIAL_STATE,

  setAutoScroll: (enabled) => {
    set({ autoScroll: enabled });
    get().pushHistory();
  },
  setAutoScrollSpeed: (speed) => {
    set({ autoScrollSpeed: speed });
  },

  setCurrentPage: (page) => {
    if (get().currentPage !== page) {
      set({ currentPage: page, selectedElement: null, activeRightTab: 'settings' });
    }
  },

  updateCoverPageProps: (props) => {
    set((state) => ({
      coverPageProps: { ...state.coverPageProps, ...props },
    }));
    get().pushHistory();
  },

  setActiveTool: (tool) => set({ activeTool: tool }),

  selectElement: (id) => {
    const { elements } = get();
    const selected = id ? elements.find(el => el.id === id) ?? null : null;

    let activeTool = get().activeTool;
    if (selected) {
      if (selected.type === 'text') activeTool = 'text';
      else if (selected.type === 'image') activeTool = 'image';
      else if (selected.type === 'shape') activeTool = 'tools';
      else if (selected.type === 'countdown' || selected.type === 'map' || selected.type === 'qr_code' || selected.type === 'calendar') activeTool = 'widgets';
    }

    set({ selectedElement: selected, activeTool });
  },

  // ── Add text element ──────────────────────────────────
  addTextElement: () => {
    const { elements } = get();
    const id = newBlockId();
    const newEl: CanvasElement = {
      id,
      type: 'text',
      x: 60 + Math.random() * 100,
      y: getViewportCenterY(get().zoom, get().canvasHeight) - 30 + Math.random() * 60,
      width: 280,
      height: 60,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      textProps: { ...DEFAULT_TEXT_PROPS, content: 'Văn bản mới' },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'text',
    });
    get().pushHistory();
  },

  // ── Add image element ─────────────────────────────────
  addImageElement: (src, name = 'Hình ảnh', x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50 + Math.random() * 80;
    const defaultY = y !== undefined ? y : Math.max(50, getViewportCenterY(get().zoom, get().canvasHeight) - 150 + Math.random() * 80);
    const newEl: CanvasElement = {
      id,
      type: 'image',
      x: defaultX,
      y: defaultY,
      width: 240,
      height: 300,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      imageProps: { ...DEFAULT_IMAGE_PROPS, src, alt: name },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'image',
    });
    get().pushHistory();
  },

  addImageElementWithFrame: (frameType) => {
    const { elements } = get();
    const id = newBlockId();
    const x = 50 + Math.random() * 80;
    const y = Math.max(50, getViewportCenterY(get().zoom, get().canvasHeight) - 150 + Math.random() * 80);

    let frameProps: Partial<ImageProperties> = {
      frameType: frameType as any,
    };

    // Apply specific frame presets
    if (frameType === 'circle') {
      frameProps.borderRadius = 999;
    } else if (frameType === 'rounded') {
      frameProps.borderRadius = 24;
    } else if (frameType === 'polaroid') {
      frameProps = {
        frameType: 'polaroid',
        borderRadius: 0,
        paddingTop: 12,
        paddingRight: 12,
        paddingBottom: 48,
        paddingLeft: 12,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderStyle: 'solid',
        shadowX: 0,
        shadowY: 8,
        shadowBlur: 16,
        shadowColor: 'rgba(0, 0, 0, 0.1)',
      };
    } else if (frameType === 'classic') {
      frameProps = {
        frameType: 'classic',
        borderRadius: 4,
        paddingTop: 12,
        paddingRight: 12,
        paddingBottom: 12,
        paddingLeft: 12,
        backgroundColor: '#ffffff',
        borderWidth: 2,
        borderColor: '#e0c4a8',
        borderStyle: 'solid',
        shadowX: 0,
        shadowY: 4,
        shadowBlur: 8,
        shadowColor: 'rgba(0, 0, 0, 0.08)',
      };
    }

    const newEl: CanvasElement = {
      id,
      type: 'image',
      x,
      y,
      width: 240,
      height: frameType === 'polaroid' ? 280 : 240,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      imageProps: {
        ...DEFAULT_IMAGE_PROPS,
        src: '',
        alt: 'Khung ảnh',
        ...frameProps
      },
    };

    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'image',
    });
    get().pushHistory();
  },

  // ── Add shape element ─────────────────────────────────
  addShapeElement: (shapeType) => {
    const { elements } = get();
    const id = newBlockId();
    const x = 50 + Math.random() * 80;
    const y = Math.max(50, getViewportCenterY(get().zoom, get().canvasHeight) - 75 + Math.random() * 80);

    let width = 150;
    let height = 150;

    if (shapeType === 'line') {
      width = 200;
      height = 4;
    } else if (shapeType === 'rectangle') {
      width = 200;
      height = 120;
    } else if (shapeType === 'triangle') {
      width = 150;
      height = 130;
    }

    const newEl: CanvasElement = {
      id,
      type: 'shape',
      x,
      y,
      width,
      height,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      shapeProps: { ...DEFAULT_SHAPE_PROPS, shapeType },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'tools',
    });
    get().pushHistory();
  },

  // ── Add countdown element ───────────────────────────────
  addCountdownElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 50;
    const newEl: CanvasElement = {
      id,
      type: 'countdown',
      x: defaultX,
      y: defaultY,
      width: 300,
      height: 100,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      countdownProps: { ...DEFAULT_COUNTDOWN_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  // ── Add Map Element ─────────────────────────────────────
  addMapElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 150;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'map',
      x: defaultX,
      y: defaultY,
      width: 400,
      height: 300,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      mapProps: { ...DEFAULT_MAP_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },



  // ── Add QR Code Element ─────────────────────────────────
  addQrCodeElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 75;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'qr_code',
      x: defaultX,
      y: defaultY,
      width: 120,
      height: 150,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      qrGiftBoxProps: { ...DEFAULT_QR_GIFT_BOX_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  // ── Add Calendar Element ─────────────────────────────────
  addCalendarElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 160;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'calendar',
      x: defaultX,
      y: defaultY,
      width: 380,
      height: 320,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      calendarProps: { ...DEFAULT_CALENDAR_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  // ── Add Album Element ────────────────────────────────────
  addAlbumElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 150;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'album',
      x: defaultX,
      y: defaultY,
      width: 380,
      height: 300,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      albumProps: { ...DEFAULT_ALBUM_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  // ── Add Form Element ─────────────────────────────────────
  addFormElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 50;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 175;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'form',
      x: defaultX,
      y: defaultY,
      width: 400,
      height: 350,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      formProps: { ...DEFAULT_FORM_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  // ── Updates ────────────────────────────────────────────
  updateTextProp: (id, key, value) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.textProps) return el;
      return { ...el, textProps: { ...el.textProps, [key]: value } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  // ── Update image prop ─────────────────────────────────
  updateImageProp: (id, key, value) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.imageProps) return el;
      return { ...el, imageProps: { ...el.imageProps, [key]: value } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  updateImageProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.imageProps) return el;
      return { ...el, imageProps: { ...el.imageProps, ...props } };
    });
    const updatedSelected =
      (selectedElement && selectedElement.id === id)
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  // ── Update shape prop ─────────────────────────────────
  updateShapeProp: (id, key, value) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.shapeProps) return el;
      return { ...el, shapeProps: { ...el.shapeProps, [key]: value } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  updateShapeProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.shapeProps) return el;
      return { ...el, shapeProps: { ...el.shapeProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  updateCountdownProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.countdownProps) return el;
      return { ...el, countdownProps: { ...el.countdownProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },

  updateMapProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.mapProps) return el;
      return { ...el, mapProps: { ...el.mapProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },

  updateQrGiftBoxProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.qrGiftBoxProps) return el;
      return { ...el, qrGiftBoxProps: { ...el.qrGiftBoxProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },

  updateCalendarProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.calendarProps) return el;
      return { ...el, calendarProps: { ...el.calendarProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },
  updateAlbumProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.albumProps) return el;
      return { ...el, albumProps: { ...el.albumProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  updateFormProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.formProps) return el;
      return { ...el, formProps: { ...el.formProps, ...props } };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },

  // ── Geometry updates ──────────────────────────────────
  togglePositionLock: (id) => {
    const element = get().elements.find(el => el.id === id);
    if (!element) return;
    replaceElement(element, { isLocked: !element.isLocked });
    get().pushHistory();
  },

  updateElementPosition: (id, x, y, size) => {
    const prev = get().elements.find(el => el.id === id);
    if (!prev || prev.isLocked || (prev.x === x && prev.y === y && !size)) return;
    replaceElement(prev, { x, y, ...size });
  },

  updateElementSize: (id, width, height) => {
    const prev = get().elements.find(el => el.id === id);
    if (!prev || prev.isLocked || (prev.width === width && prev.height === height)) return;
    replaceElement(prev, { width, height });
  },

  updateElementRotation: (id, rotation) => {
    const prev = get().elements.find(el => el.id === id);
    if (!prev || prev.isLocked || prev.rotation === rotation) return;
    replaceElement(prev, { rotation });
  },

  setCropElementId: (id) => set({ cropElementId: id }),

  setAiModalState: (state) => set({ aiModalState: state }),

  updateElementCrop: (id, cropData, newWidth, newHeight) => {
    if (get().elements.find(el => el.id === id)?.isLocked) return;
    const { elements, selectedElement } = get();
    const updated = elements.map((el) => {
      if (el.id !== id || !el.imageProps) return el;
      return {
        ...el,
        width: newWidth,
        height: newHeight,
        imageProps: { ...el.imageProps, crop: cropData },
      };
    });
    const updatedSelected =
      selectedElement?.id === id
        ? updated.find((el) => el.id === id) ?? null
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
  },

  updateCanvasBackground: (props) => {
    set((state) => ({
      canvasBackground: { ...state.canvasBackground, ...props }
    }));
    get().pushHistory();
  },

  addRecentColor: (color) => {
    set((state) => {
      const colors = state.recentColors.filter((c) => c !== color);
      colors.unshift(color);
      if (colors.length > 12) colors.pop();
      return { recentColors: colors };
    });
  },

  // ── Delete / Duplicate ────────────────────────────────
  deleteElement: (id) => {
    const { elements } = get();
    set({
      elements: elements.filter((el) => el.id !== id),
      selectedElement: null,
    });
    get().pushHistory();
  },

  // ── Add Button Contact Element ───────────────────────────
  addButtonContactElement: (x, y) => {
    const { elements } = get();
    const id = newBlockId();
    const defaultX = x !== undefined ? x : 100;
    const defaultY = y !== undefined ? y : getViewportCenterY(get().zoom, get().canvasHeight) - 30;
    const newEl: import('../types/editor.types').CanvasElement = {
      id,
      type: 'button_contact',
      x: defaultX,
      y: defaultY,
      width: 180,
      height: 48,
      zIndex: elements.length > 0 ? Math.max(...elements.map(el => el.zIndex)) + 1 : 1,
      rotation: 0,
      buttonContactProps: { ...DEFAULT_BUTTON_CONTACT_PROPS },
    };
    set({
      elements: [...elements, newEl],
      selectedElement: newEl,
      activeTool: 'widgets',
    });
    get().pushHistory();
  },

  updateButtonContactProps: (id, props) => {
    const { elements, selectedElement } = get();
    const next = elements.map(el => el.id === id
      ? { ...el, buttonContactProps: { ...el.buttonContactProps!, ...props } }
      : el);
    set({ elements: next, selectedElement: next.find(el => el.id === selectedElement?.id) ?? null });
    get().pushHistory();
  },

  duplicateElement: (id) => {
    const source = get().elements.find(el => el.id === id);
    if (source) get().pasteElement(source);
  },

  pasteElement: (source, offset = 20) => {
    const { elements, canvasWidth, canvasHeight } = get();
    const limit = (pos: number, size: number, edge: number) =>
      Math.max(16 - size, Math.min(edge - 16, pos + offset));
    // Element content is immutable. Retain the copy even after editing or deleting its source.
    const copy: CanvasElement = {
      ...source, id: newBlockId(), isLocked: false,
      x: limit(source.x, source.width, canvasWidth),
      y: limit(source.y, source.height, canvasHeight),
      zIndex: elements.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1,
    };
    set({ elements: [...elements, copy], selectedElement: copy });
    get().pushHistory();
  },

  // ── Canvas controls ───────────────────────────────────
  setZoom: (zoom) => set({ zoom: Math.max(25, Math.min(200, zoom)) }),
  setCanvasSize: (width, height) =>
    set({
      canvasWidth: Math.max(50, Math.round(width)),
      canvasHeight: Math.max(50, Math.round(height)),
    }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  setActiveRightTab: (tab) => set({ activeRightTab: tab }),
  toggleAIColorPanel: () => set((s) => ({ showAIColorPanel: !s.showAIColorPanel })),

  // ── Uploaded images management ────────────────────────
  addUploadedImage: (img) =>
    set((s) => ({ uploadedImages: [...s.uploadedImages, img] })),
  removeUploadedImage: (id) =>
    set((s) => ({ uploadedImages: s.uploadedImages.filter((i) => i.id !== id) })),

  // ── Uploaded music management ────────────────────────
  addUploadedMusic: (music) =>
    set((s) => ({ uploadedMusics: [music, ...s.uploadedMusics] })),
  removeUploadedMusic: (id) => {
    set((s) => {
      const musicToRemove = s.uploadedMusics.find((m) => m.id === id);
      if (musicToRemove && musicToRemove.src.startsWith('blob:')) {
        URL.revokeObjectURL(musicToRemove.src);
      }
      return {
        uploadedMusics: s.uploadedMusics.filter((m) => m.id !== id),
        music: s.music?.id === id ? null : s.music,
      };
    });
  },

  applyAIImage: async (src) => {
    const { aiModalState, updateImageProp, pushHistory, setAiModalState } = get();
    if (!aiModalState) return;
    const apply = (url: string) => {
      if (get().aiModalState !== aiModalState) return;
      updateImageProp(aiModalState.elementId, 'src', url);
      pushHistory();
      setAiModalState(null);
    };
    if (!src.startsWith('data:')) return apply(src);
    try {
      const blob = await (await fetch(src)).blob();
      if (get().aiModalState !== aiModalState) return;
      await get().uploadImages([new File([blob], 'ai.webp', { type: blob.type })], apply);
    } catch {
      toast.error('Không thể tải ảnh đã xử lý.');
    }
  },

  uploadImages: async (files, apply) => {
    const current = session;
    const images = files.filter(file => file.type.startsWith('image/'));
    if (!images.length) return;
    set(state => ({ pendingUploads: state.pendingUploads + 1 }));
    try {
      // Bound upload memory on mobile and preserve the order of the selected files.
      for (const file of images) {
        if (current !== session) break;
        try {
          const asset = await assetsApi.uploadAsset(file);
          if (current !== session) break;
          get().addUploadedImage({
            id: asset.id, src: asset.url, name: file.name, thumbnailSrc: asset.thumbnailUrl || asset.url,
          });
          apply(asset.url, file);
        } catch {
          if (current === session) toast.error('Không tải được ảnh ' + file.name);
        }
      }
    } finally {
      if (current === session) set(state => ({ pendingUploads: state.pendingUploads - 1 }));
    }
  },

  fetchUploadedAssets: async () => {
    const current = session;
    const { uploadedImages, uploadedMusics } = get();
    try {
      const assets = await assetsApi.getAssets();
      if (current !== session || get().uploadedImages !== uploadedImages || get().uploadedMusics !== uploadedMusics) return;
      const images: UploadedImage[] = [];
      const musics: MusicProperties[] = [];

      assets.forEach(asset => {
        if (asset.type === 'image' || asset.type === 'video') {
          images.push({
            id: asset.id,
            src: asset.url,
            name: `Ảnh của tôi`, // Optional: extract filename from url if needed
            thumbnailSrc: asset.thumbnailUrl || asset.url,
          });
        } else if (asset.type === 'audio') {
          musics.push({
            id: asset.id,
            name: `Nhạc của tôi`,
            src: asset.url,
            duration: asset.durationMs ? asset.durationMs / 1000 : 0,
            source: 'uploaded',
            autoPlay: true,
            loop: true,
            volume: 0.5
          });
        }
      });

      set({ uploadedImages: images, uploadedMusics: musics });
    } catch (error) {
      console.error('Failed to fetch assets', error);
    }
  },

  // ── Music ─────────────────────────────────────────────
  setMusic: (music) => {
    set({ music });
    get().pushHistory();
  },

  // ── Layer ordering (Z-Index) ──────────────────────────
  bringElementForward: (id) => {
    const { elements, selectedElement } = get();

    let sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);
    const index = sorted.findIndex((el) => el.id === id);
    if (index === -1 || index === sorted.length - 1) return; // already on top

    // Swap with the element directly above
    const temp = sorted[index];
    sorted[index] = sorted[index + 1];
    sorted[index + 1] = temp;

    // Re-assign z-index cleanly
    const updatedElements = sorted.map((el, i) => el.zIndex === i + 1 ? el : { ...el, zIndex: i + 1 });

    const updatedSelected = updatedElements.find(el => el.id === selectedElement?.id) ?? null;

    set({ elements: updatedElements, selectedElement: updatedSelected });
    get().pushHistory();
  },

  bringElementToFront: (id: string) => {
    const { elements, selectedElement } = get();
    let sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);
    const index = sorted.findIndex((el) => el.id === id);
    if (index === -1 || index === sorted.length - 1) return;
    const target = sorted[index];
    sorted.splice(index, 1);
    sorted.push(target);
    const updatedElements = sorted.map((el, i) => el.zIndex === i + 1 ? el : { ...el, zIndex: i + 1 });
    const updatedSelected = updatedElements.find(el => el.id === selectedElement?.id) ?? null;
    set({ elements: updatedElements, selectedElement: updatedSelected });
    get().pushHistory();
  },
  sendElementToBack: (id: string) => {
    const { elements, selectedElement } = get();
    let sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);
    const index = sorted.findIndex((el) => el.id === id);
    if (index === -1 || index === 0) return;
    const target = sorted[index];
    sorted.splice(index, 1);
    sorted.unshift(target);
    const updatedElements = sorted.map((el, i) => el.zIndex === i + 1 ? el : { ...el, zIndex: i + 1 });
    const updatedSelected = updatedElements.find(el => el.id === selectedElement?.id) ?? null;
    set({ elements: updatedElements, selectedElement: updatedSelected });
    get().pushHistory();
  },

  sendElementBackward: (id) => {
    const { elements, selectedElement } = get();

    let sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);
    const index = sorted.findIndex((el) => el.id === id);
    if (index === -1 || index === 0) return; // already on bottom

    // Swap with the element directly below
    const temp = sorted[index];
    sorted[index] = sorted[index - 1];
    sorted[index - 1] = temp;

    // Re-assign z-index cleanly
    const updatedElements = sorted.map((el, i) => el.zIndex === i + 1 ? el : { ...el, zIndex: i + 1 });

    const updatedSelected = updatedElements.find(el => el.id === selectedElement?.id) ?? null;

    set({ elements: updatedElements, selectedElement: updatedSelected });
    get().pushHistory();
  },

  alignElementToPage: (id: string, align: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'middle') => {
    const { elements, canvasWidth, canvasHeight, selectedElement } = get();
    const element = elements.find((el) => el.id === id);
    if (!element || element.isLocked) return;
    const w = element.width;
    const h = element.height;
    // current element center
    const curCenterX = element.x + w / 2;
    const curCenterY = element.y + h / 2;

    let targetCenterX = curCenterX;
    let targetCenterY = curCenterY;

    switch (align) {
      case 'left':
        targetCenterX = w / 2;
        break;
      case 'right':
        targetCenterX = canvasWidth - w / 2;
        break;
      case 'center':
        targetCenterX = canvasWidth / 2;
        break;
      case 'top':
        targetCenterY = h / 2;
        break;
      case 'bottom':
        targetCenterY = canvasHeight - h / 2;
        break;
      case 'middle':
        targetCenterY = canvasHeight / 2;
        break;
    }

    const newX = Math.round(targetCenterX - w / 2);
    const newY = Math.round(targetCenterY - h / 2);

    const updated = elements.map((el) => (el.id === id ? { ...el, x: newX, y: newY } : el));
    const updatedSelected = (selectedElement && selectedElement.id === id) ? { ...selectedElement, x: newX, y: newY } as CanvasElement : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected });
    get().pushHistory();
  },



  // ── History ───────────────────────────────────────────

  pushHistory: () => {
    const { history, historyIndex } = get();
    const entry = snapshot(get());
    if (sameCanvas(history[historyIndex], entry)) return;
    // All edits replace the affected objects. Undo can share every untouched block.
    const next = history.slice(Math.max(0, historyIndex - 49), historyIndex + 1);
    next.push(entry);
    set({ history: next, historyIndex: next.length - 1 });
  },

  undo: () => {
    const { history, historyIndex } = get();
    if (historyIndex > 0) {
      const entry = history[historyIndex - 1];
      const selectedId = get().selectedElement?.id;
      set({ ...entry, historyIndex: historyIndex - 1,
        selectedElement: entry.elements.find(el => el.id === selectedId) ?? null });

    }
  },

  redo: () => {
    const { history, historyIndex } = get();
    if (historyIndex < history.length - 1) {
      const entry = history[historyIndex + 1];
      const selectedId = get().selectedElement?.id;
      set({ ...entry, historyIndex: historyIndex + 1,
        selectedElement: entry.elements.find(el => el.id === selectedId) ?? null });

    }
  },
  // ── Animation ────────────────────────────────────────
  updateAnimationProps: (id, props) => {
    const { elements, selectedElement } = get();
    const updated = elements.map((el) =>
      el.id === id
        ? { ...el, animationProps: { ...(el.animationProps ?? DEFAULT_ANIMATION_PROPS), ...props } }
        : el
    );
    const updatedSelected =
      selectedElement?.id === id
        ? { ...selectedElement, animationProps: { ...(selectedElement.animationProps ?? DEFAULT_ANIMATION_PROPS), ...props } }
        : selectedElement;
    set({ elements: updated, selectedElement: updatedSelected, activeGlobalAnimationPreset: null });
    get().pushHistory();
    get().triggerAnimationPreview();
  },

  applyGlobalAnimation: (presetId, preset) => {
    const { elements, selectedElement } = get();

    // Sort elements by Y coordinate (or zIndex) to determine sequential order.
    const sorted = [...elements].sort((a, b) => a.y - b.y);

    const order = new Map(sorted.map((el, i) => [el.id, i]));
    const updated = elements.map((el) => {
      const props = preset(order.get(el.id)!);
      return {
        ...el,
        animationProps: { ...(el.animationProps ?? DEFAULT_ANIMATION_PROPS), ...props }
      };
    });

    const updatedSelected = selectedElement
      ? updated.find(el => el.id === selectedElement.id) ?? null
      : null;

    set({ elements: updated, selectedElement: updatedSelected, activeGlobalAnimationPreset: presetId });
    get().pushHistory();
    get().triggerAnimationPreview();
  },

  triggerAnimationPreview: () => {
    set((state) => ({ animationPreviewTick: state.animationPreviewTick + 1 }));
  },

  // ── Reset về bản trắng ────────────────────────────────
  resetEditorToBlank: () => {
    const current = startSession();
    set(INITIAL_STATE);
    current.ready();
  },

  saveNow: (explicit = false) => {
    if (explicit && get().pendingUploads) {
      toast.info('Vui lòng đợi tải ảnh xong rồi lưu.');
      return Promise.resolve(false);
    }
    return session.save(explicit);
  },
  hasUnsavedChanges: () => session.dirty(),
  loadCardData: (id) => loadDocument(id, false),
  loadTemplateData: (id) => loadDocument(id, true),
  };

  function replaceElement(prev: CanvasElement, changes: Partial<CanvasElement>) {
    const { elements, selectedElement } = get();
    const updated = { ...prev, ...changes };
    const next = elements.slice();
    next[elements.indexOf(prev)] = updated;
    set({ elements: next, selectedElement: selectedElement?.id === prev.id ? updated : selectedElement });
  }

  async function loadDocument(id: string, template: boolean) {
    const current = startSession();
    set({
      ...INITIAL_STATE,
      cardId: template ? null : id,
      templateId: template ? id : null,
      editorMode: template ? 'template' : 'card',
      isLoadingEditor: true,
    });
    try {
      const data = template
        ? await templatesEditorApi.getTemplateCanvas(id)
        : await cardsApi.getCard(id);
      if (session !== current) return;
      if (!Array.isArray(data.blocks)) throw new Error('Thiết kế không hợp lệ');
      const elements: CanvasElement[] = data.blocks.map(decodeCanvasBlock);

      const background = { ...INITIAL_BACKGROUND, ...data.background };
      if (background.type === 'color') {
        background.type = 'solid';
        background.color = background.value || '#ffffff';
      }
      const settings = template ? background : data.settings ?? {};
      // An element may extend beyond the canvas intentionally (for example a cropped image).
      const height = settings.canvasHeight ?? background.canvasHeight
        ?? elements.reduce((max, el) => Math.max(max, el.y + el.height), INITIAL_STATE.canvasHeight);
      const autoScroll = settings.autoScroll ?? background.autoScroll ?? false;
      const autoScrollSpeed = settings.autoScrollSpeed ?? background.autoScrollSpeed ?? 50;
      const loaded: Snapshot = {
        elements,
        canvasBackground: background,
        music: settings.music ?? null,
        canvasWidth: settings.canvasWidth ?? data.canvasWidth ?? INITIAL_STATE.canvasWidth,
        canvasHeight: height,
        autoScroll,
        autoScrollSpeed,
        coverPageProps: { ...DEFAULT_COVER_PAGE_PROPS, ...settings.coverPage },
      };
      set({ ...loaded, history: [loaded], isLoadingEditor: false });
      current.ready(settings.canvasHeight !== get().canvasHeight, !settings.coverPage);
    } catch (error) {
      if (session !== current) return;
      console.error('Không tải được thiết kế', error);
      set({ isLoadingEditor: false, loadFailed: true });
    }
  }
});
