import React from 'react';
import { Check, AlertCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error';

interface ToastProps {
  message: string | null;
  variant?: ToastVariant;
}

export const Toast: React.FC<ToastProps> = ({ message, variant = 'success' }) => {
  if (!message) return null;

  const isError = variant === 'error';

  return (
    <div
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2 bg-zinc-900 border text-zinc-100 text-xs rounded-lg shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150 pointer-events-none select-none max-w-md ${
        isError ? 'border-red-500/50' : 'border-zinc-700/80'
      }`}
    >
      <div
        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
          isError
            ? 'bg-red-500/20 text-red-400'
            : 'bg-emerald-500/20 text-emerald-400'
        }`}
      >
        {isError ? (
          <AlertCircle className="w-3 h-3 stroke-[2.2]" />
        ) : (
          <Check className="w-2.5 h-2.5 stroke-[2.5]" />
        )}
      </div>
      <span>{message}</span>
    </div>
  );
};
