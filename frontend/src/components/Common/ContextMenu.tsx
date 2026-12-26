import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ContextMenuItem {
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  items: (ContextMenuItem | 'separator')[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  const estimatedWidth = 240;
  const estimatedHeight = items.length * 30 + 10;
  const [pos, setPos] = useState<{ left: number; top: number }>(() => ({
    left: Math.max(8, Math.min(x, window.innerWidth - estimatedWidth - 10)),
    top: Math.max(8, Math.min(y, window.innerHeight - estimatedHeight - 10)),
  }));

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    const nextLeft = Math.max(8, Math.min(x, maxLeft));
    const nextTop = Math.max(8, Math.min(y, maxTop));
    setPos((prev) =>
      prev.left === nextLeft && prev.top === nextTop ? prev : { left: nextLeft, top: nextTop }
    );
  }, [x, y, items.length]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      className="fixed z-50 min-w-[230px] max-h-[calc(100vh-16px)] overflow-y-auto bg-zinc-900 border border-zinc-700/80 rounded-lg shadow-2xl py-1 text-xs select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {items.map((item, idx) => {
        if (item === 'separator') {
          return <div key={idx} className="my-1 border-t border-zinc-800" />;
        }
        return (
          <button
            key={idx}
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick();
            }}
            className={`w-full px-3 py-1.5 flex items-center justify-between transition-colors ${
              item.disabled
                ? 'text-zinc-500 cursor-default italic'
                : item.danger
                ? 'text-zinc-300 hover:text-red-400 hover:bg-zinc-800'
                : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
            }`}
          >
            <div className="flex items-center gap-2 whitespace-nowrap">
              {item.icon && <span className="w-3.5 h-3.5 flex items-center justify-center text-zinc-400 shrink-0">{item.icon}</span>}
              <span>{item.label}</span>
            </div>
            {item.shortcut && (
              <span className="text-[10px] text-zinc-500 font-mono ml-4 whitespace-nowrap shrink-0">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};
