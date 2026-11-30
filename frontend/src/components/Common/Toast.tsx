import React from 'react';
import { Check } from 'lucide-react';

interface ToastProps {
  message: string | null;
}

export const Toast: React.FC<ToastProps> = ({ message }) => {
  if (!message) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2 bg-zinc-900 border border-zinc-700/80 text-zinc-100 text-xs rounded-lg shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150 pointer-events-none select-none">
      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
      </div>
      <span>{message}</span>
    </div>
  );
};
