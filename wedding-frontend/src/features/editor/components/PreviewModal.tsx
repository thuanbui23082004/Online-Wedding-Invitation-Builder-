import { toast } from 'sonner';
import { cardsApi } from '../../../api/cardsApi';
import { EditorDialog } from './EditorDialog';
import { useShallow } from 'zustand/react/shallow';
import React, { useEffect, useState } from 'react';
import { useEditorStore } from '../store/editorStore';
import { CardRenderer } from './CardRenderer';
import { CoverPagePreview } from './CoverPagePreview';

interface PreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PreviewModal({ isOpen, onClose }: PreviewModalProps) {
  const { elements, canvasBackground, canvasWidth, canvasHeight, cardId, autoScroll, autoScrollSpeed } =
    useEditorStore(useShallow(state => ({
      elements: state.elements, canvasBackground: state.canvasBackground, canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight, cardId: state.cardId,
      autoScroll: state.autoScroll, autoScrollSpeed: state.autoScrollSpeed,
    })));
  const [shareUrl, setShareUrl] = useState('');
  const resumeTimer = React.useRef<number | undefined>(undefined);
  const pauseScroll = () => {
    window.clearTimeout(resumeTimer.current);
    setIsHovered(true);
  };
  const resumeScroll = () => {
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setIsHovered(false), 2000);
  };
  useEffect(() => () => window.clearTimeout(resumeTimer.current), []);
  useEffect(() => {
    if (!cardId || !isOpen) return;
    let active = true;
    cardsApi.getCardSummary(cardId).then(card => {
      if (active && card.status === 'published' && card.isPublic && card.slug) {
        setShareUrl(window.location.origin + '/share/' + card.slug);
      }
    }).catch(() => { /* Preview remains usable offline. */ });
    return () => { active = false; };
  }, [cardId, isOpen]);
  const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [containerWidth, setContainerWidth] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const coverPageProps = useEditorStore((state) => state.coverPageProps);
  const [showCover, setShowCover] = useState(coverPageProps.enabled !== false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const innerContainerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [isOpen]);
  useEffect(() => {
    if (isOpen && containerRef.current) {
      containerRef.current.scrollTop = 0;
      setShowCover(coverPageProps.enabled !== false);
    }
  }, [isOpen, coverPageProps.enabled]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);
  // Auto-scroll logic (Super Smooth Implementation)
  useEffect(() => {
    if (!autoScroll || !containerRef.current || !isOpen || isHovered || showCover) {
      if (innerContainerRef.current) {
        innerContainerRef.current.style.transform = `translateY(0px)`;
      }
      return;
    }

    const container = containerRef.current;
    const innerContainer = innerContainerRef.current;
    let animationFrameId: number;
    let lastTime = performance.now();
    let exactScrollTop = container.scrollTop;

    // Speed mapping: autoScrollSpeed is 10-100.
    // Max speed (100) = ~120px/sec. Min speed (10) = ~12px/sec.
    const pixelsPerSecond = (autoScrollSpeed / 100) * 120;

    const scrollStep = (currentTime: number) => {
      // Prevent massive jumps if tab was inactive
      let deltaTime = (currentTime - lastTime) / 1000;
      if (deltaTime > 0.1) deltaTime = 0.016;
      lastTime = currentTime;

      exactScrollTop += pixelsPerSecond * deltaTime;

      const integerScroll = Math.floor(exactScrollTop);
      const fractionalScroll = exactScrollTop - integerScroll;

      container.scrollTop = integerScroll;

      // Sub-pixel translation for buttery smooth animation
      if (innerContainer) {
        innerContainer.style.transform = `translateY(-${fractionalScroll}px)`;
      }

      // Stop if reached bottom
      if (container.scrollTop + container.clientHeight < container.scrollHeight - 1) {
        animationFrameId = requestAnimationFrame(scrollStep);
      } else if (innerContainer) {
        innerContainer.style.transform = `translateY(0px)`;
      }
    };

    const timeoutId = setTimeout(() => {
      lastTime = performance.now();
      exactScrollTop = container.scrollTop;
      animationFrameId = requestAnimationFrame(scrollStep);
    }, 1500); // Wait 1.5s before starting scroll

    return () => {
      clearTimeout(timeoutId);
      cancelAnimationFrame(animationFrameId);
      if (innerContainer) {
        innerContainer.style.transform = `translateY(0px)`;
      }
    };
  }, [isOpen, autoScroll, autoScrollSpeed, isHovered, showCover, windowSize.w]);

  if (!isOpen) return null;

  const isMobile = windowSize.w < 768;

  // Phone mockup dimensions
  const PHONE_INNER_W = 500;
  const PHONE_INNER_H = 926;

  // Calculate dynamic scale based on the actual measured container width (fixes scrollbar clipping)
  const actualContainerWidth = containerWidth || (isMobile ? windowSize.w - 32 : PHONE_INNER_W);
  const safeCanvasWidth = canvasWidth;
  const scale = actualContainerWidth / safeCanvasWidth;

  // Scale down the phone mockup if the user's screen is too small
  const phoneFrameH = PHONE_INNER_H + 24;
  const phoneFrameW = PHONE_INNER_W + 24;
  const phoneScale = isMobile ? 1 : Math.min(1, (windowSize.h - 100) / phoneFrameH, (windowSize.w - 40) / phoneFrameW);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Đã sao chép liên kết mời');
    } catch {
      toast.error('Trình duyệt chưa cho phép sao chép liên kết.');
    }
  };

  return (
    <EditorDialog label="Xem trước thiệp" onClose={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
      }}
    >
      <style>{`
        .preview-scroll-container::-webkit-scrollbar {
           width: 5px;
       
        }
          .preview-scroll-container::-webkit-scrollbar-track {
          background: transparent;
        }
           .preview-scroll-container::-webkit-scrollbar-thumb {
          background: rgba(235, 76, 76, 0.35);
          border-radius: 9999px;
        }
        .preview-scroll-container::-webkit-scrollbar-thumb:hover {
          background: rgba(235, 76, 76, 0.6);
        }
           .preview-scroll-container {
            scrollbar-width: thin;
          scrollbar-color: rgba(235, 76, 76, 0.35) transparent;
        }
      `}</style>
      <div
        style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
        onClick={(e) => e.stopPropagation()} // Prevent close when clicking inside
      >
        {isMobile ? (
          // Mobile view: Full screen without phone mockup
          <div
            ref={containerRef}
            className="preview-scroll-container"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onTouchStart={pauseScroll} onTouchEnd={resumeScroll} onTouchCancel={resumeScroll}
            style={{
              width: windowSize.w - 32,
              height: windowSize.h - 80,
              position: 'relative',
              borderRadius: 8,
              overflowY: showCover ? 'hidden' : 'auto',
              overflowX: 'hidden',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
              backgroundColor: '#fff',
            }}
          >
            <div ref={innerContainerRef} style={{
              width: actualContainerWidth,
              height: canvasHeight * scale,
              position: 'relative',
            }}>
              <div style={{
                width: safeCanvasWidth,
                height: canvasHeight,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                position: 'absolute',
                top: 0,
                left: 0,
              }}>
                <CardRenderer elements={elements} background={canvasBackground} canvasWidth={canvasWidth} />
              </div>
            </div>

            {/* Cover Page Overlay */}
            <div style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              zIndex: 100,
              transition: 'opacity 0.8s ease-in-out, transform 0.8s ease-in-out',
              opacity: showCover ? 1 : 0,
              transform: showCover ? 'translateY(0)' : 'translateY(-20px)',
              pointerEvents: showCover ? 'auto' : 'none',
              backgroundColor: '#fff' // To prevent seeing Canvas below during fade
            }}>
              <CoverPagePreview onOpen={() => setShowCover(false)} />
            </div>
          </div>
        ) : (
          // Desktop view: Phone mockup
          <div
            style={{
              width: phoneFrameW,
              height: phoneFrameH,
              backgroundColor: '#000',
              borderRadius: 36,
              padding: 12,
              position: 'relative',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              transform: `scale(${phoneScale})`,
              transformOrigin: 'top center',
              marginBottom: phoneFrameH * (phoneScale - 1),
            }}
          >
            {/* Notch */}
            <div
              style={{
                position: 'absolute',
                top: 12,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 120,
                height: 24,
                backgroundColor: '#000',
                borderBottomLeftRadius: 16,
                borderBottomRightRadius: 16,
                zIndex: 10,
              }}
            />

            {/* Screen */}
            <div
              ref={containerRef}
              className="preview-scroll-container"
              onMouseEnter={() => setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
              onTouchStart={pauseScroll} onTouchEnd={resumeScroll} onTouchCancel={resumeScroll}
              style={{
                width: PHONE_INNER_W,
                height: PHONE_INNER_H,
                backgroundColor: '#fff',
                borderRadius: 24,
                overflowY: showCover ? 'hidden' : 'auto',
                overflowX: 'hidden',
                position: 'relative',
              }}
            >
              <div ref={innerContainerRef} style={{
                width: actualContainerWidth,
                height: canvasHeight * scale,
                position: 'relative',
              }}>
                <div style={{
                  width: safeCanvasWidth,
                  height: canvasHeight,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  position: 'absolute',
                  top: 0,
                  left: 0,
                }}>
                  <CardRenderer elements={elements} background={canvasBackground} canvasWidth={safeCanvasWidth} />
                </div>
              </div>

              {/* Cover Page Overlay */}
              <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                zIndex: 100,
                transition: 'opacity 0.8s ease-in-out, transform 0.8s ease-in-out',
                opacity: showCover ? 1 : 0,
                transform: showCover ? 'translateY(0)' : 'translateY(-20px)',
                pointerEvents: showCover ? 'auto' : 'none',
                backgroundColor: '#fff' // To prevent seeing Canvas below during fade
              }}>
                <CoverPagePreview onOpen={() => setShowCover(false)} />
              </div>
            </div>

            {/* Home Indicator */}
            <div
              style={{
                position: 'absolute',
                bottom: 18,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 100,
                height: 4,
                backgroundColor: 'rgba(255, 255, 255, 0.5)',
                borderRadius: 4,
                zIndex: 10,
                pointerEvents: 'none',
              }}
            />
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ marginTop: 24, display: 'flex', gap: 16 }}>
          {shareUrl && <button
            onClick={handleCopyLink}
            style={{
              backgroundColor: '#f43f5e',
              color: 'white',
              padding: '10px 20px',
              borderRadius: 9999,
              fontWeight: 600,
              fontSize: 14,
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 4px 6px -1px rgba(244, 63, 94, 0.3)',
            }}
          >
            Sao chép liên kết mời
          </button>}
          <button
            onClick={onClose}
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.2)',
              color: 'white',
              padding: '10px 20px',
              borderRadius: 9999,
              fontWeight: 600,
              fontSize: 14,
              border: '1px solid rgba(255, 255, 255, 0.3)',
              cursor: 'pointer',
            }}
          >
            Đóng
          </button>
        </div>
      </div>
    </EditorDialog>
  );
}
