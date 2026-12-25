import { useState } from 'react';
import { ChevronDown, ChevronUp, FileHeart, Mail } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import '../styles/Filmstrip.css';

export function Filmstrip() {
  const [open, setOpen] = useState(true);
  const page = useEditorStore(state => state.currentPage);
  const enabled = useEditorStore(state => state.coverPageProps.enabled !== false);
  const { setCurrentPage } = useEditorStore.getState();
  if (!open) {
    return <button className="filmstrip-show" aria-label="Hiện danh sách trang" onClick={() => setOpen(true)}>
      <ChevronUp size={16} /> Trang
    </button>;
  }
  return (
    <nav className="editor-filmstrip" aria-label="Các trang thiệp">
      <button aria-pressed={page === 'cover'} onClick={() => setCurrentPage('cover')}>
        <Mail size={17} /> Mở đầu{!enabled && ' (ẩn)'}
      </button>
      <button aria-pressed={page === 'main'} onClick={() => setCurrentPage('main')}>
        <FileHeart size={17} /> Thiệp chính
      </button>
      <button className="filmstrip-hide" aria-label="Ẩn danh sách trang" title="Ẩn danh sách trang"
        onClick={() => setOpen(false)}><ChevronDown size={18} /></button>
    </nav>
  );
}
