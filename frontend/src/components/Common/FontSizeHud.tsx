import React from 'react';
import { Type } from 'lucide-react';
import {
  DEFAULT_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  MAX_EDITOR_FONT_SIZE,
} from '../../utils/fontSize';

interface FontSizeHudProps {
  fontSize: number | null;
}

export const FontSizeHud: React.FC<FontSizeHudProps> = ({ fontSize }) => {
  if (fontSize === null) return null;

  let suffix: string | null = null;
  if (fontSize === DEFAULT_EDITOR_FONT_SIZE) {
    suffix = 'Default';
  } else if (fontSize === MIN_EDITOR_FONT_SIZE) {
    suffix = 'Min';
  } else if (fontSize === MAX_EDITOR_FONT_SIZE) {
    suffix = 'Max';
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-none select-none flex items-center gap-2 px-3 py-1.5 bg-zinc-900/95 border border-zinc-700/80 text-zinc-100 text-xs rounded-lg shadow-2xl backdrop-blur-sm animate-in fade-in duration-100"
    >
      <Type className="w-3.5 h-3.5 text-blue-400 shrink-0" />
      <span className="font-mono tabular-nums">{fontSize} px</span>
      {suffix && <span className="text-zinc-400">· {suffix}</span>}
    </div>
  );
};
