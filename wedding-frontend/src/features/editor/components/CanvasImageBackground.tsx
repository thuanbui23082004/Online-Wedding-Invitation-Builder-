import type { BackgroundProperties } from '../types/editor.types';

export function CanvasImageBackground({ background }: { background: BackgroundProperties }) {
  if (background.type !== 'image' || !background.imageSrc) return null;
  return (
    <div aria-hidden style={{
      position: 'absolute', inset: 0, pointerEvents: 'none',
      backgroundImage: 'url("' + background.imageSrc + '")',
      backgroundSize: 'cover', backgroundPosition: 'center',
      opacity: background.imageOpacity ?? 1,
    }} />
  );
}
