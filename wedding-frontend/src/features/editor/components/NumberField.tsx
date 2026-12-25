import { useState } from 'react';

interface NumberFieldProps {
  className: string;
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  disabled?: boolean;
}

// Intermediate input such as an empty field or a minus sign is not a canvas edit.
export function NumberField({ className, label, value, onCommit, min, disabled }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input type="number" className={className} aria-label={label} disabled={disabled} min={min}
      value={draft ?? Math.round(value)}
      onChange={event => setDraft(event.target.value)}
      onBlur={() => {
        if (draft && Number.isFinite(Number(draft))) {
          const next = Math.max(min ?? -Infinity, Math.round(Number(draft)));
          if (next !== Math.round(value)) onCommit(next);
        }
        setDraft(null);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          setDraft(null);
          // Restore before leaving so blur cannot commit the cancelled value.
          const input = event.currentTarget;
          requestAnimationFrame(() => input.blur());
        } else if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
