import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  Columns2,
  FileCode2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Sun,
  Moon,
  Copy,
  Download,
  Image as ImageIcon,
  ImageDown,
  Save,
  Check,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { RawMarkdownEditor } from './RawMarkdownEditor';
import { ResizeHandle } from '../Common/ResizeHandle';
import { ToastVariant } from '../Common/Toast';
import {
  DiagramTheme,
  renderMermaidSvg,
  exportMermaidToPngBase64,
  saveExportedSvg,
  saveExportedPng,
  copySvgToClipboard,
  copyPngBase64ToClipboard,
} from '../../utils/mermaidRenderer';
import {
  getDiagramDisplayName,
  STARTER_MERMAID_TEMPLATE,
} from '../../utils/diagramFiles';

export type MermaidViewMode = 'preview' | 'split' | 'code';

interface MermaidEditorProps {
  content: string;
  filePath: string;
  isDirty: boolean;
  autoSave?: boolean;
  autoSaveMode?: 'blur' | 'debounce';
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  fontSize?: number;
  onContentChange: (newContent: string) => void;
  onSave: (customContent?: string) => void;
  onToast?: (message: string, variant?: ToastVariant) => void;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4.0;

export const MermaidEditor: React.FC<MermaidEditorProps> = ({
  content,
  filePath,
  isDirty,
  autoSave = true,
  autoSaveMode = 'blur',
  showLineNumbers = true,
  wordWrap = true,
  fontSize,
  onContentChange,
  onSave,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<MermaidViewMode>('preview');
  const [theme, setTheme] = useState<DiagramTheme>('dark');
  const [code, setCode] = useState(content);
  const [renderedSvg, setRenderedSvg] = useState<string>('');
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);

  // Pan & Zoom state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const hasAutoFitRef = useRef(false);

  // Split pane width (pixels for left code pane)
  const [codePaneWidth, setCodePaneWidth] = useState<number>(420);

  // Keep latest values for blur/unmount autosave
  const latestCodeRef = useRef(code);
  latestCodeRef.current = code;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const filePathRef = useRef(filePath);
  filePathRef.current = filePath;

  // Sync external content changes (e.g. file watcher reload)
  useEffect(() => {
    setCode(content);
  }, [content]);

  // Reset auto-fit when switching files
  useEffect(() => {
    hasAutoFitRef.current = false;
  }, [filePath]);

  // Debounced auto-save when enabled
  useEffect(() => {
    if (!autoSave || autoSaveMode !== 'debounce' || !isDirty || filePath.startsWith('untitled-')) return;
    const timer = window.setTimeout(() => {
      if (isDirtyRef.current && !filePathRef.current.startsWith('untitled-')) {
        onSaveRef.current(latestCodeRef.current);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [code, isDirty, autoSave, autoSaveMode, filePath]);

  // Save on unmount if dirty & auto-save is enabled
  useEffect(() => {
    return () => {
      if (autoSaveRef.current && isDirtyRef.current && !filePathRef.current.startsWith('untitled-')) {
        onSaveRef.current(latestCodeRef.current);
      }
    };
  }, []);

  // Save on window blur when autoSaveMode === 'blur'
  useEffect(() => {
    const handleWindowBlur = () => {
      if (
        autoSaveRef.current &&
        autoSaveMode === 'blur' &&
        isDirtyRef.current &&
        !filePathRef.current.startsWith('untitled-')
      ) {
        onSaveRef.current(latestCodeRef.current);
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [autoSaveMode]);

  const fitToView = useCallback((w?: number, h?: number) => {
    const container = canvasRef.current;
    const diagramW = w ?? svgSize.width;
    const diagramH = h ?? svgSize.height;
    if (!container || diagramW <= 0 || diagramH <= 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = container.getBoundingClientRect();
    const pad = 48;
    const availW = Math.max(100, rect.width - pad * 2);
    const availH = Math.max(100, rect.height - pad * 2);
    const scale = Math.min(availW / diagramW, availH / diagramH, 1.5);
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(scale.toFixed(2))));
    setZoom(clamped);
    setPan({ x: 0, y: 0 });
  }, [svgSize.width, svgSize.height]);

  // Debounced Mermaid rendering
  useEffect(() => {
    let cancelled = false;
    const trimmed = code.trim();
    if (!trimmed) {
      setRenderedSvg('');
      setSvgSize({ width: 0, height: 0 });
      setRenderError(null);
      setIsRendering(false);
      return;
    }

    setIsRendering(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await renderMermaidSvg(trimmed, theme);
        if (cancelled) return;
        setRenderedSvg(res.svg);
        setSvgSize({ width: res.width, height: res.height });
        setRenderError(null);

        if (!hasAutoFitRef.current && res.width > 0 && res.height > 0) {
          hasAutoFitRef.current = true;
          requestAnimationFrame(() => fitToView(res.width, res.height));
        }
      } catch (err: any) {
        if (cancelled) return;
        const msg = err?.message || String(err) || 'Invalid Mermaid syntax';
        setRenderError(msg);
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, theme, fitToView]);

  const handleCodeChange = useCallback(
    (next: string) => {
      setCode(next);
      onContentChange(next);
    },
    [onContentChange]
  );

  const handleInsertStarter = () => {
    handleCodeChange(STARTER_MERMAID_TEMPLATE);
    hasAutoFitRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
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
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleZoomIn = () =>
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev * 1.2).toFixed(2))));
  const handleZoomOut = () =>
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev / 1.2).toFixed(2))));
  const handleZoomReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCopySvg = async () => {
    if (!renderedSvg) return;
    try {
      await copySvgToClipboard(renderedSvg);
      onToast?.('Copied Mermaid SVG to clipboard');
    } catch {
      onToast?.('Failed to copy SVG to clipboard', 'error');
    }
  };

  const handleCopyPng = async () => {
    if (!code.trim()) return;
    try {
      const pngBase64 = await exportMermaidToPngBase64(code, theme);
      await copyPngBase64ToClipboard(pngBase64);
      onToast?.('Copied Mermaid PNG to clipboard');
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to copy PNG to clipboard', 'error');
    }
  };

  const handleExportSvg = async () => {
    if (!renderedSvg) return;
    try {
      const base = getDiagramDisplayName(filePath);
      const saved = await saveExportedSvg(`${base}.svg`, renderedSvg);
      if (saved) onToast?.(`Exported ${base}.svg`);
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to export SVG', 'error');
    }
  };

  const handleExportPng = async () => {
    if (!code.trim()) return;
    try {
      const base = getDiagramDisplayName(filePath);
      const pngBase64 = await exportMermaidToPngBase64(code, theme);
      const saved = await saveExportedPng(`${base}.png`, pngBase64);
      if (saved) onToast?.(`Exported ${base}.png`);
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to export PNG', 'error');
    }
  };

  const handleResizeCodePane = useCallback((deltaX: number) => {
    setCodePaneWidth((prev) => {
      const maxW = Math.max(300, window.innerWidth - 360);
      return Math.max(240, Math.min(maxW, prev + deltaX));
    });
  }, []);

  const handleResetCodePane = useCallback(() => {
    setCodePaneWidth(420);
  }, []);

  const showPreview = viewMode === 'preview' || viewMode === 'split';
  const showCode = viewMode === 'code' || viewMode === 'split';

  return (
    <div className="flex flex-col h-full bg-workspace-bg text-workspace-text select-none">
      {/* Mermaid Toolbar */}
      <div className="h-10 px-3 bg-workspace-bg border-b border-workspace-border flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
        {/* Left: Mode switcher */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-md bg-workspace-surface p-0.5 border border-workspace-border text-xs">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              title="Preview Only"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                viewMode === 'preview'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              title="Split Code & Live Preview"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                viewMode === 'split'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('code')}
              title="Mermaid Source Code"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                viewMode === 'code'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Code</span>
            </button>
          </div>

          <span className="hidden xl:inline text-[11px] font-mono text-purple-300/80 bg-purple-500/10 border border-purple-500/25 px-1.5 py-0.5 rounded">
            Mermaid
          </span>
        </div>

        {/* Center: Zoom & Theme controls (when preview is shown) */}
        {showPreview && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleZoomOut}
              title="Zoom Out"
              className="p-1.5 rounded hover:bg-workspace-surface text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleZoomReset}
              title="Reset Zoom to 100%"
              className="px-1.5 py-0.5 rounded hover:bg-workspace-surface text-[11px] font-mono text-zinc-300 min-w-[46px] text-center transition-colors"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom In"
              className="p-1.5 rounded hover:bg-workspace-surface text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fitToView()}
              title="Fit Diagram to View"
              className="p-1.5 rounded hover:bg-workspace-surface text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleZoomReset}
              title="Reset Pan & Zoom"
              className="p-1.5 rounded hover:bg-workspace-surface text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <span className="mx-1 h-4 w-px bg-workspace-border" />

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={`Switch diagram canvas to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
              className="flex items-center gap-1 px-2 py-1 rounded bg-workspace-surface hover:bg-workspace-border text-xs text-zinc-300 transition-colors"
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
          </div>
        )}

        {/* Right: Export & Save */}
        <div className="flex items-center gap-1 shrink-0">
          {showPreview && (
            <>
              <button
                type="button"
                onClick={handleCopyPng}
                disabled={!renderedSvg}
                title="Copy Diagram as PNG Image to Clipboard"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-200 disabled:opacity-40 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden lg:inline">Copy PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                disabled={!renderedSvg}
                title="Download as PNG"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-200 disabled:opacity-40 transition-colors"
              >
                <ImageDown className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden lg:inline">PNG</span>
              </button>
              <button
                type="button"
                onClick={handleCopySvg}
                disabled={!renderedSvg}
                title="Copy SVG to Clipboard"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-300 disabled:opacity-40 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Copy SVG</span>
              </button>
              <button
                type="button"
                onClick={handleExportSvg}
                disabled={!renderedSvg}
                title="Download as SVG"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-300 disabled:opacity-40 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">SVG</span>
              </button>
              <span className="mx-1 h-4 w-px bg-workspace-border" />
            </>
          )}

          <button
            type="button"
            onClick={() => onSave(latestCodeRef.current)}
            title="Save (Ctrl+S)"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              isDirty
                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                : 'bg-workspace-surface text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isDirty ? (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Saved</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Code Editor Pane */}
        {showCode && (
          <div
            data-editor-zoom-surface="true"
            style={viewMode === 'split' ? { width: `${codePaneWidth}px` } : undefined}
            className={`h-full min-h-0 p-2 ${
              viewMode === 'split' ? 'shrink-0' : 'flex-1'
            }`}
          >
            <RawMarkdownEditor
              value={code}
              onChange={handleCodeChange}
              onSave={() => onSave(latestCodeRef.current)}
              onBlur={() => {
                if (autoSave && autoSaveMode === 'blur' && isDirtyRef.current && !filePathRef.current.startsWith('untitled-')) {
                  onSaveRef.current(latestCodeRef.current);
                }
              }}
              showLineNumbers={showLineNumbers}
              wordWrap={wordWrap}
              fontSize={fontSize}
            />
          </div>
        )}

        {viewMode === 'split' && (
          <ResizeHandle
            side="left"
            onResize={handleResizeCodePane}
            onReset={handleResetCodePane}
          />
        )}

        {/* Interactive Diagram Preview Pane */}
        {showPreview && (
          <div
            ref={canvasRef}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            className={`relative flex-1 min-w-0 h-full overflow-hidden flex items-center justify-center transition-colors ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            } ${theme === 'dark' ? 'bg-[#121215]' : 'bg-[#f8fafc]'}`}
          >
            {/* Subtle dot grid background */}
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

            {!code.trim() ? (
              <div className="relative z-10 flex flex-col items-center justify-center text-center p-8 max-w-sm">
                <Sparkles className="w-10 h-10 text-purple-400/70 mb-3" />
                <h3
                  className={`text-sm font-semibold mb-1 ${
                    theme === 'dark' ? 'text-zinc-200' : 'text-zinc-800'
                  }`}
                >
                  Empty Mermaid Diagram
                </h3>
                <p
                  className={`text-xs mb-4 ${
                    theme === 'dark' ? 'text-zinc-400' : 'text-zinc-600'
                  }`}
                >
                  Insert a starter flowchart or switch to Split / Code mode to author your diagram.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInsertStarter}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
                  >
                    Insert Starter Flowchart
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('split')}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
                  >
                    Open Split Editor
                  </button>
                </div>
              </div>
            ) : renderedSvg ? (
              <div
                className="relative z-10 select-none transition-transform duration-75 ease-out origin-center"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
                dangerouslySetInnerHTML={{ __html: renderedSvg }}
              />
            ) : renderError ? (
              <div className="relative z-10 max-w-lg mx-4 p-4 rounded-xl bg-red-950/90 border border-red-500/40 text-red-100 shadow-2xl select-text">
                <div className="flex items-center gap-2 font-semibold text-xs text-red-300 mb-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Mermaid Syntax Error</span>
                </div>
                <pre className="text-[11px] font-mono whitespace-pre-wrap break-words text-red-200/90">
                  {renderError}
                </pre>
              </div>
            ) : isRendering ? (
              <div className="relative z-10 text-xs text-zinc-400">Rendering diagram…</div>
            ) : null}

            {/* Non-blocking syntax error toast banner when keeping last valid render */}
            {renderError && renderedSvg && (
              <div className="absolute bottom-3 left-3 right-3 z-20 max-w-2xl mx-auto px-3 py-2 rounded-lg bg-red-950/95 border border-red-500/50 text-red-100 shadow-xl flex items-start gap-2 select-text">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-red-300">
                    Syntax Error (showing last valid render)
                  </div>
                  <div className="text-[11px] font-mono text-red-200/90 truncate" title={renderError}>
                    {renderError}
                  </div>
                </div>
              </div>
            )}

            {/* Subtle interaction hint */}
            {renderedSvg && !renderError && (
              <div
                className={`pointer-events-none absolute bottom-2.5 right-3 z-10 text-[10px] font-mono px-2 py-0.5 rounded ${
                  theme === 'dark'
                    ? 'bg-zinc-900/80 text-zinc-500 border border-zinc-800/80'
                    : 'bg-white/80 text-zinc-500 border border-zinc-200'
                }`}
              >
                Scroll to zoom · Drag to pan
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
