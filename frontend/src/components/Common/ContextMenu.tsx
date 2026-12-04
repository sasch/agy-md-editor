import React, { useEffect, useRef } from 'react';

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

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = () => onClose();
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

  // Adjust position so it doesn't clip outside viewport
  const menuWidth = 220;
  const menuHeight = items.length * 30 + 10;
  const adjustedX = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 10));
  const adjustedY = Math.max(8, Math.min(y, window.innerHeight - menuHeight - 10));

  return (
    <div
      ref={menuRef}
      style={{ left: `${adjustedX}px`, top: `${adjustedY}px` }}
      className="fixed z-50 min-w-[200px] bg-zinc-900 border border-zinc-700/80 rounded-lg shadow-2xl py-1 text-xs select-none animate-in fade-in zoom-in-95 duration-100"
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
            <div className="flex items-center gap-2">
              {item.icon && <span className="w-3.5 h-3.5 flex items-center justify-center text-zinc-400">{item.icon}</span>}
              <span>{item.label}</span>
            </div>
            {item.shortcut && (
              <span className="text-[10px] text-zinc-500 font-mono ml-4">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};
