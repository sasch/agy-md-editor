import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ResizeHandleProps {
  side: 'left' | 'right';
  onResize: (deltaX: number) => void;
  onReset: () => void;
}

/**
 * Draggable vertical divider for resizing sidebars with the mouse.
 * Double-click resets the sidebar to its default width.
 */
export const ResizeHandle: React.FC<ResizeHandleProps> = ({ side, onResize, onReset }) => {
  const [dragging, setDragging] = useState(false);
  const lastXRef = useRef<number>(0);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    lastXRef.current = e.clientX;
    setDragging(true);
  }, []);

  useEffect(() => {
    if (!dragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - lastXRef.current;
      if (dx !== 0) {
        lastXRef.current = e.clientX;
        onResize(side === 'left' ? dx : -dx);
      }
    };

    const handleMouseUp = () => {
      setDragging(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragging, onResize, side]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      onMouseDown={handleMouseDown}
      onDoubleClick={onReset}
      title="Drag to resize sidebar (double-click to reset)"
      className={`w-1 shrink-0 cursor-col-resize transition-colors relative z-20 ${
        dragging
          ? 'bg-blue-500'
          : 'bg-transparent hover:bg-blue-500/60'
      }`}
    />
  );
};
