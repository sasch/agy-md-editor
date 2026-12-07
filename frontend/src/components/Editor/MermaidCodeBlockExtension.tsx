import React, { useEffect, useState } from 'react';
import CodeBlock from '@tiptap/extension-code-block';
import { NodeViewContent, NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import {
  Eye,
  FileCode2,
  Sun,
  Moon,
  Copy,
  Check,
  AlertTriangle,
  Workflow,
  Maximize2,
  Image as ImageIcon,
  ImageDown,
} from 'lucide-react';
import {
  DiagramTheme,
  renderMermaidSvg,
  copySvgToClipboard,
  copyPngBase64ToClipboard,
  exportMermaidToPngBase64,
  saveExportedPng,
} from '../../utils/mermaidRenderer';
import { DiagramLightboxModal } from './DiagramLightboxModal';

const MermaidCodeBlockView: React.FC<NodeViewProps> = ({ node, extension }) => {
  const language = String(node.attrs.language || '').trim().toLowerCase();
  const isMermaid = language === 'mermaid';
  const codeText = node.textContent || '';

  // Start in Preview mode if the mermaid block already has content; start in Code mode if empty
  const [showCode, setShowCode] = useState<boolean>(() => !codeText.trim());
  const [theme, setTheme] = useState<DiagramTheme>('dark');
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [copiedPng, setCopiedPng] = useState(false);
  const [statusNote, setStatusNote] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const showStatus = (text: string, isError = false) => {
    setStatusNote({ text, isError });
    window.setTimeout(() => {
      setStatusNote((cur) => (cur?.text === text ? null : cur));
    }, isError ? 3500 : 1800);
  };

  useEffect(() => {
    if (!isMermaid) return;
    let cancelled = false;
    const trimmed = codeText.trim();
    if (!trimmed) {
      setSvg('');
      setError(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await renderMermaidSvg(trimmed, theme);
        if (cancelled) return;
        setSvg(res.svg);
        setError(null);
      } catch (err: any) {
        if (cancelled) return;
        setError(err?.message || 'Invalid Mermaid syntax');
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isMermaid, codeText, theme]);

  if (!isMermaid) {
    const htmlAttrs = (extension.options?.HTMLAttributes || {}) as Record<string, string>;
    return (
      <NodeViewWrapper as="div" className="my-3">
        <pre
          className={
            htmlAttrs.class ||
            'rounded-lg bg-zinc-900 p-4 font-mono text-xs text-zinc-200 border border-zinc-800 overflow-x-auto'
          }
        >
          <NodeViewContent as={'code' as 'div'} className={language ? `language-${language}` : undefined} />
        </pre>
      </NodeViewWrapper>
    );
  }

  const handleCopySvg = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!svg) return;
    try {
      await copySvgToClipboard(svg);
      setCopiedSvg(true);
      window.setTimeout(() => setCopiedSvg(false), 1500);
    } catch (err: any) {
      showStatus(err?.message || 'Copy SVG failed', true);
    }
  };

  const handleCopyPng = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!codeText.trim()) return;
    try {
      const pngBase64 = await exportMermaidToPngBase64(codeText, theme);
      await copyPngBase64ToClipboard(pngBase64);
      setCopiedPng(true);
      window.setTimeout(() => setCopiedPng(false), 1600);
    } catch (err: any) {
      showStatus(err?.message || 'Copy PNG failed', true);
    }
  };

  const handleDownloadPng = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!codeText.trim()) return;
    try {
      const pngBase64 = await exportMermaidToPngBase64(codeText, theme);
      const saved = await saveExportedPng('mermaid-diagram.png', pngBase64);
      if (saved) {
        showStatus('Saved PNG');
      }
    } catch (err: any) {
      showStatus(err?.message || 'Download PNG failed', true);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      className="my-4 rounded-xl border border-zinc-800 bg-zinc-900/70 overflow-hidden shadow-sm"
    >
      {/* Inline Mermaid Block Header */}
      <div
        contentEditable={false}
        className="flex items-center justify-between px-3 py-1.5 bg-zinc-900 border-b border-zinc-800/90 text-xs select-none"
      >
        <div className="flex items-center gap-1.5 text-purple-300 font-medium">
          <Workflow className="w-3.5 h-3.5 text-purple-400" />
          <span>Mermaid Diagram</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowCode((prev) => !prev)}
            title={showCode ? 'Hide Mermaid Code' : 'Edit Mermaid Code'}
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              showCode
                ? 'bg-blue-600 text-white'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white'
            }`}
          >
            {showCode ? (
              <>
                <Eye className="w-3 h-3" />
                <span>Done Editing</span>
              </>
            ) : (
              <>
                <FileCode2 className="w-3 h-3" />
                <span>Edit Code</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={`Switch preview to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
          >
            {theme === 'dark' ? (
              <Moon className="w-3 h-3 text-blue-400" />
            ) : (
              <Sun className="w-3 h-3 text-amber-400" />
            )}
          </button>

          {statusNote && (
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                statusNote.isError
                  ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              }`}
            >
              {statusNote.text}
            </span>
          )}

          {svg && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsLightboxOpen(true);
                }}
                title="Open fullscreen zoom & pan viewer"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600/90 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Zoom</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPng}
                title="Copy Diagram as PNG Image to Clipboard"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
              >
                {copiedPng ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">PNG Copied</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3 h-3 text-sky-400" />
                    <span className="hidden sm:inline">Copy PNG</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadPng}
                title="Download Diagram as PNG"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
              >
                <ImageDown className="w-3 h-3 text-emerald-400" />
                <span className="hidden md:inline">PNG</span>
              </button>

              <button
                type="button"
                onClick={handleCopySvg}
                title="Copy SVG to Clipboard"
                className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
              >
                {copiedSvg ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Editable Mermaid Source (always mounted so ProseMirror keeps text intact) */}
      <pre
        className={`m-0 px-4 py-3 bg-zinc-950/90 font-mono text-xs text-zinc-200 border-b border-zinc-800 overflow-x-auto ${
          showCode ? 'block' : 'hidden'
        }`}
      >
        <NodeViewContent as={'code' as 'div'} className="language-mermaid" />
      </pre>

      {/* Rendered SVG Diagram */}
      <div
        contentEditable={false}
        onClick={() => {
          if (svg) setIsLightboxOpen(true);
        }}
        title={svg ? 'Click to open fullscreen zoom & pan viewer' : undefined}
        className={`group relative p-4 overflow-x-auto flex flex-col items-center justify-center min-h-[72px] transition-colors ${
          svg ? 'cursor-zoom-in' : ''
        } ${theme === 'dark' ? 'bg-[#121215]' : 'bg-white'}`}
      >
        {!codeText.trim() ? (
          <span className="text-xs text-zinc-500 italic">
            Type Mermaid syntax above (e.g. flowchart TD) to render live preview…
          </span>
        ) : svg ? (
          <>
            <div
              className="max-w-full agy-mermaid-inline-svg"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <span
              className={`pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-2 right-2.5 text-[10px] font-mono px-2 py-0.5 rounded ${
                theme === 'dark'
                  ? 'bg-zinc-900/85 text-zinc-400 border border-zinc-800'
                  : 'bg-white/90 text-zinc-600 border border-zinc-200'
              }`}
            >
              Click to zoom
            </span>
          </>
        ) : error ? (
          <div className="w-full max-w-xl p-3 rounded-lg bg-red-950/80 border border-red-500/40 text-red-200 text-xs font-mono">
            <div className="flex items-center gap-1.5 font-sans font-semibold text-red-300 mb-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Mermaid Syntax Error</span>
            </div>
            <div className="whitespace-pre-wrap break-words">{error}</div>
          </div>
        ) : (
          <span className="text-xs text-zinc-500">Rendering Mermaid diagram…</span>
        )}

        {error && svg && (
          <div className="mt-2 w-full px-2.5 py-1.5 rounded bg-red-950/90 border border-red-500/40 text-[11px] font-mono text-red-200 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="truncate" title={error}>
              {error}
            </span>
          </div>
        )}
      </div>

      <DiagramLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        title="Mermaid Diagram"
        kind="mermaid"
        svg={svg}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        mermaidCode={codeText}
      />
    </NodeViewWrapper>
  );
};

export const MermaidCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MermaidCodeBlockView);
  },
});
