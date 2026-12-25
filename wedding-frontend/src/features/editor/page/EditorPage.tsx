import { watchEditorKeys } from './editorKeys';
// ============================================================
// EDITOR PAGE - Main editor layout assembler
// ============================================================

import styles from '../styles/editor.module.css';
import { Header } from '../components/Header';
import { LeftToolbar } from '../components/LeftToolbar';
import { MainCanvas } from '../components/Canvas';
import { RightPanel } from '../components/RightPanel';
import { Filmstrip } from '../components/Filmstrip';
import { ImageCropModal } from '../components/ImageCropModal';
import { AIRemoveBgModal } from '../components/AIModals/AIRemoveBgModal';
import { AIExpandModal } from '../components/AIModals/AIExpandModal';
import { AIRemoveObjectModal } from '../components/AIModals/AIRemoveObjectModal';
import { LoadingScreen } from '../../../pages/Loading/Loadingpage';
import { LinhAIWidget } from '../../linh-ai/components/LinhAIWidget';

import { useShallow } from 'zustand/react/shallow';
import { sameCanvas } from '../store/canvasPatch';
import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useEditorStore } from '../store/editorStore';
import { useAuthStore } from '../../../store/authStore';
import { assetsApi } from '../../../api/assetsApi';
import type { Asset } from '../../../api/assetsApi';
import { SlidersHorizontal } from 'lucide-react';
const SAVE_DELAY = 4000;
const MAX_DELAY = 30000;

function watchEdits() {
  let timer: number | undefined;
  let deadline: number | undefined;
  const clear = () => {
    window.clearTimeout(timer);
    window.clearTimeout(deadline);
    timer = deadline = undefined;
  };
  const flush = () => {
    clear();
    const state = useEditorStore.getState();
    if (state.hasUnsavedChanges()) void state.saveNow();
  };
  const unsubscribe = useEditorStore.subscribe((state, previous) => {
    if (state.isLoadingEditor || state.loadFailed || previous.isLoadingEditor) {
      clear();
      return;
    }
    if (state.autoSaveStatus === 'saved' && previous.autoSaveStatus !== 'saved') clear();
    if (state.autoSaveStatus === 'error' && previous.autoSaveStatus !== 'error') {
      clear();
      timer = window.setTimeout(flush, MAX_DELAY);
    }
    if (sameCanvas(state, previous)) return;
    if (!state.hasUnsavedChanges()) {
      clear();
      if (state.autoSaveStatus !== 'saving') useEditorStore.setState({ autoSaveStatus: 'idle' });
      return;
    }
    if (state.autoSaveStatus !== 'saving' && state.autoSaveStatus !== 'dirty') {
      useEditorStore.setState({ autoSaveStatus: 'dirty' });
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, SAVE_DELAY);
    deadline ??= window.setTimeout(flush, MAX_DELAY);
  });
  const onHide = () => { if (document.hidden) flush(); };
  const onLeave = (event: BeforeUnloadEvent) => {
    if (useEditorStore.getState().hasUnsavedChanges() || useEditorStore.getState().pendingUploads) {
      flush();
      event.preventDefault();
      event.returnValue = true;
    }
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('beforeunload', onLeave);
  window.addEventListener('online', flush);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('beforeunload', onLeave);
    window.removeEventListener('online', flush);
    flush();
  };
}

export function EditorPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isInitialized } = useAuthStore();
  const { cardId, templateId, isLoadingEditor, loadFailed, cropElementId, aiModalState } =
    useEditorStore(useShallow(({ cardId, templateId, isLoadingEditor, loadFailed, cropElementId, aiModalState }) =>
      ({ cardId, templateId, isLoadingEditor, loadFailed, cropElementId, aiModalState })));

  const [searchParams] = useSearchParams();
  const cardIdParam = searchParams.get('id');
  const templateIdParam = searchParams.get('templateId');

  // Ngăn chặn giật (flicker) bằng cách kiểm tra xem dữ liệu trong store đã khớp với URL chưa
  const isDataMismatch =
    (location.pathname === '/design/template' ? templateIdParam !== templateId : !!cardIdParam && cardIdParam !== cardId);
  const showLoading = !isInitialized || !user || isLoadingEditor || isDataMismatch;
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const breakpoint = window.matchMedia('(max-width: 768px)');
    const update = () => setIsMobile(breakpoint.matches);
    breakpoint.addEventListener('change', update);
    return () => breakpoint.removeEventListener('change', update);
  }, []);

  const userId = user?.id;
  const role = user?.role;
  useEffect(() => {
    if (!isInitialized) return;
    const isTemplate = location.pathname === '/design/template';
    if (!userId || (role === 'admin') !== isTemplate) {
      navigate('/login', { replace: true });
      return;
    }
    const state = useEditorStore.getState();
    if (isTemplate) {
      if (!templateIdParam) {
        navigate('/admin', { replace: true });
        return;
      }
      if (!state.isLoadingEditor || state.templateId !== templateIdParam) void state.loadTemplateData(templateIdParam);
    } else if (cardIdParam) {
      if (!state.isLoadingEditor || state.cardId !== cardIdParam) void state.loadCardData(cardIdParam);
    } else {
      state.resetEditorToBlank();
    }
    return watchEdits();
  }, [isInitialized, userId, role, navigate, location.pathname, cardIdParam, templateIdParam]);

  useEffect(() => {
    if (!showLoading && !loadFailed) return watchEditorKeys();
  }, [showLoading, loadFailed, cardIdParam, templateIdParam]);

  // ── Inject Custom Fonts ────────────────────────────────────
  const [fontsData, setFontsData] = useState<{ systemFonts: Asset[], myFonts: Asset[] }>({ systemFonts: [], myFonts: [] });

  useEffect(() => {
    if (isInitialized && user) {
      assetsApi.getFonts().then(data => setFontsData(data)).catch(err => console.error("Failed to load fonts", err));
    }
  }, [isInitialized, user]);

  useEffect(() => {
    let styleEl = document.getElementById('custom-fonts');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'custom-fonts';
      document.head.appendChild(styleEl);
    }

    let css = '';
    const allFonts = [...fontsData.systemFonts, ...fontsData.myFonts];
    allFonts.forEach(font => {
      // thumbnailUrl lưu tên phông chữ gốc
      if (font.thumbnailUrl) {
        css += `
          @font-face {
            font-family: "${font.thumbnailUrl}";
            src: url("${font.url}");
            font-display: swap;
          }
        `;
      }
    });
    styleEl.innerHTML = css;
  }, [fontsData]);

  return (
    <div className={styles['editor-root']}>
      {/* ── Header ──────────────────────── */}
      {!showLoading && !loadFailed && <Header />}

      {/* ── Main Body ───────────────────── */}
      <div className={styles['editor-body']}>
        {loadFailed && !showLoading ? (
          <div role="alert" style={{ margin: 'auto', textAlign: 'center' }}>
            <p>Không tải được thiết kế. Đã tạm dừng tự động lưu.</p>
            <button onClick={() => window.location.reload()}>Thử lại</button>
          </div>
        ) : showLoading ? (
          <div style={{ flex: 1 }}>
            <LoadingScreen />
          </div>
        ) : (
          <>
            {/* Left Toolbar */}
            <LeftToolbar isMobile={isMobile} />

            {/* Center: Canvas + Filmstrip */}
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', position: 'relative' }}>
              <MainCanvas />
              <Filmstrip />

              {/* Floating button to open Right Panel when closed (desktop only) */}
              {!isMobile && !isRightPanelOpen && (
                <button
                  className="editor-expand-right-btn"
                  onClick={() => setIsRightPanelOpen(true)}
                  title="Mở cài đặt thuộc tính"
                >
                  <SlidersHorizontal size={16} />
                </button>
              )}

            </div>

            {/* Right Properties Panel */}
            {!isMobile && isRightPanelOpen && (
              <RightPanel onCollapse={() => setIsRightPanelOpen(false)} />
            )}
          </>
        )}
      </div>

      {/* ── Modals ───────────────────────── */}
      {cropElementId && <ImageCropModal />}
      {aiModalState?.type === 'remove-bg' && <AIRemoveBgModal />}
      {aiModalState?.type === 'expand' && <AIExpandModal />}
      {aiModalState?.type === 'remove-object' && <AIRemoveObjectModal />}

      {/* ── DearLove AI Chatbot ──────────────── */}
      <LinhAIWidget />
    </div>
  );
}
