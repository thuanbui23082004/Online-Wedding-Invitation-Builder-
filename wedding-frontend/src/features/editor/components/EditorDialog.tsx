import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

interface DialogProps {
  label: string;
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  busy?: boolean;
  closeOnBackdrop?: boolean;
}

export function EditorDialog({ label, onClose, className, style, children, busy, closeOnBackdrop = true }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div ref={ref} className={className} style={style} role="dialog" aria-label={label} aria-modal="true" tabIndex={-1}
      onClick={event => {
        event.stopPropagation();
        if (!busy && closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.preventDefault();
          if (!busy) onClose();
        } else if (event.key === 'Tab') {
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'button, a[href], input, textarea, select, [tabindex]'
          )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length > 0);
          const index = controls.indexOf(document.activeElement as HTMLElement);
          if (index === -1 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
            event.preventDefault();
            controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
          }
        }
      }}>
      {children}
    </div>
  );
}
