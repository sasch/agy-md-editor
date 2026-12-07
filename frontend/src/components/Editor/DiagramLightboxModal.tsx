import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Sun,
  Moon,
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  ImageDown,
  Workflow,
  PenTool,
} from 'lucide-react';
import {
  DiagramTheme,
  copySvgToClipboard,
  copyPngBase64ToClipboard,
  saveExportedSvg,
  saveExportedPng,
  exportMermaidToPngBase64,
  svgStringToPngBase64,
} from '../../utils/mermaidRenderer';

interface DiagramLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  kind: 'mermaid' | 'excalidraw';
  svg: string;
  theme: DiagramTheme;
  onToggleTheme?: () => void;
  /** Original Mermaid source (enables crisp non-tainted PNG export for inline Mermaid blocks) */
  mermaidCode?: string;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 6.0;

function measureSvgDimensions(svgString: string): { width: number; height: number } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (svgEl) {
      const vb = svgEl.getAttribute('viewBox');
      if (vb) {
        const parts = vb
          .trim()
          .split(/[\s,]+/)
          .map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          return { width: parts[2], height: parts[3] };
        }
      }
      const w = parseFloat(svgEl.getAttribute('width') || '');
      const h = parseFloat(svgEl.getAttribute('height') || '');
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        return { width: w, height: h };
      }
    }
  } catch {
    // fallback below
  }
  return { width: 800, height: 600 };
}

export const DiagramLightboxModal: React.FC<DiagramLightboxModalProps> = ({
  isOpen,
  onClose,
  title,
  kind,
  svg,
  theme,
  onToggleTheme,
  mermaidCode,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [copiedPng, setCopiedPng] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const showFeedback = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, isError ? 4000 : 2000);
  };

  const fitToScreen = useCallback(() => {
    const container = canvasRef.current;
    if (!container || !svg) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const { width, height } = measureSvgDimensions(svg);
    const rect = container.getBoundingClientRect();
    const pad = 56;
    const availW = Math.max(120, rect.width - pad * 2);
    const availH = Math.max(120, rect.height - pad * 2);
    const scale = Math.min(availW / width, availH / height, 2.5);
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(scale.toFixed(2))));
    setZoom(clamped);
    setPan({ x: 0, y: 0 });
  }, [svg]);

  // Auto-fit when opened
  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => fitToScreen());
    return () => cancelAnimationFrame(raf);
  }, [isOpen, fitToScreen]);

  // Keyboard shortcuts while open: Esc closes, +/- zoom, 0 resets, f fits
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((prev) => Math.min(MAX_ZOOM, Number((prev * 1.2).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((prev) => Math.max(MIN_ZOOM, Number((prev / 1.2).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        fitToScreen();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose, fitToScreen]);

  if (!isOpen) return null;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev * factor).toFixed(3)))));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const buildPngBase64 = async (): Promise<string> => {
    if (kind === 'mermaid' && mermaidCode) {
      return exportMermaidToPngBase64(mermaidCode, theme);
    }
    return svgStringToPngBase64(svg, theme === 'dark' ? '#18181b' : '#ffffff', 2);
  };

  const handleCopySvg = async () => {
    if (!svg) return;
    try {
      await copySvgToClipboard(svg);
      setCopiedSvg(true);
      window.setTimeout(() => setCopiedSvg(false), 1500);
    } catch (err: any) {
      showFeedback(err?.message || 'Failed to copy SVG', true);
    }
  };

  const handleCopyPng = async () => {
    if (!svg) return;
    try {
      const pngBase64 = await buildPngBase64();
      await copyPngBase64ToClipboard(pngBase64);
      setCopiedPng(true);
      showFeedback('PNG copied to clipboard');
      window.setTimeout(() => setCopiedPng(false), 1600);
    } catch (err: any) {
      showFeedback(err?.message || 'Failed to copy PNG to clipboard', true);
    }
  };

  const sanitizeFilename = (name: string) =>
    name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'diagram';

  const handleExportSvg = async () => {
    if (!svg) return;
    try {
      const saved = await saveExportedSvg(`${sanitizeFilename(title)}.svg`, svg);
      if (saved) showFeedback('Saved SVG');
    } catch (err: any) {
      showFeedback(err?.message || 'Failed to save SVG', true);
    }
  };

  const handleExportPng = async () => {
    if (!svg) return;
    try {
      const baseName = sanitizeFilename(title);
      const pngBase64 = await buildPngBase64();
      const saved = await saveExportedPng(`${baseName}.png`, pngBase64);
      if (saved) showFeedback('Saved PNG');
    } catch (err: any) {
      showFeedback(err?.message || 'Failed to save PNG', true);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Lightbox Toolbar */}
      <div className="h-12 px-4 bg-zinc-900/95 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
        {/* Left: Title */}
        <div className="flex items-center gap-2 min-w-0">
          {kind === 'excalidraw' ? (
            <PenTool className="w-4 h-4 text-indigo-400 shrink-0" />
          ) : (
            <Workflow className="w-4 h-4 text-purple-400 shrink-0" />
          )}
          <span className="text-sm font-semibold text-zinc-100 truncate">{title}</span>
        </div>

        {/* Center: Zoom & Pan controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((prev) => Math.max(MIN_ZOOM, Number((prev / 1.25).toFixed(2))))}
            title="Zoom Out (-)"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset Zoom to 100% (0)"
            className="px-2 py-1 rounded-md hover:bg-zinc-800 text-xs font-mono text-zinc-200 min-w-[54px] text-center transition-colors"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((prev) => Math.min(MAX_ZOOM, Number((prev * 1.25).toFixed(2))))}
            title="Zoom In (+)"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            title="Fit to Screen (F)"
            className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-zinc-800 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset Pan & Zoom (0)"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onToggleTheme && (
            <>
              <span className="mx-1 h-4 w-px bg-zinc-700" />
              <button
                type="button"
                onClick={onToggleTheme}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} background`}
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 transition-colors"
              >
                {theme === 'dark' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-blue-400" />
                    <span className="hidden md:inline">Dark</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden md:inline">Light</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>

        {/* Right: Export & Close */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopyPng}
            title="Copy PNG Image to Clipboard"
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-100 font-medium transition-colors"
          >
            {copiedPng ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span className="hidden sm:inline">{copiedPng ? 'PNG Copied' : 'Copy PNG'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            title="Download as PNG"
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600/90 hover:bg-blue-500 text-xs text-white font-medium transition-colors"
          >
            <ImageDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download PNG</span>
          </button>

          <span className="mx-1 h-4 w-px bg-zinc-700" />

          <button
            type="button"
            onClick={handleCopySvg}
            title="Copy SVG to Clipboard"
            className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-zinc-800 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            {copiedSvg ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">{copiedSvg ? 'Copied' : 'Copy SVG'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            title="Download as SVG"
            className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-zinc-800 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">SVG</span>
          </button>

          <span className="mx-1 h-4 w-px bg-zinc-700" />

          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="p-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Zoom & Pan Canvas */}
      <div
        ref={canvasRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`relative flex-1 overflow-hidden flex items-center justify-center transition-colors ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${theme === 'dark' ? 'bg-[#121215]' : 'bg-[#f8fafc]'}`}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              theme === 'dark'
                ? 'radial-gradient(#3f3f46 1px, transparent 1px)'
                : 'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        <div
          className="relative z-10 origin-center transition-transform duration-75 ease-out"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />

        {feedback && (
          <div
            className={`absolute bottom-3 left-4 z-20 px-3 py-1.5 rounded-lg text-xs font-medium shadow-xl border ${
              feedback.isError
                ? 'bg-red-950/95 text-red-200 border-red-500/50'
                : 'bg-zinc-900/95 text-emerald-300 border-emerald-500/40'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div
          className={`pointer-events-none absolute bottom-3 right-4 z-10 text-[11px] font-mono px-2.5 py-1 rounded-md ${
            theme === 'dark'
              ? 'bg-zinc-900/85 text-zinc-400 border border-zinc-800'
              : 'bg-white/90 text-zinc-600 border border-zinc-200'
          }`}
        >
          Scroll or +/- to zoom · Drag to pan · F to fit · Esc to close
        </div>
      </div>
    </div>,
    document.body
  );
};
