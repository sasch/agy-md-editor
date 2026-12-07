import React, { useEffect, useMemo, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import {
  ExternalLink,
  Sun,
  Moon,
  RefreshCw,
  AlertTriangle,
  Workflow,
  PenTool,
  Maximize2,
  Image as ImageIcon,
  ImageDown,
  Check,
} from 'lucide-react';
import { FileNode } from '../../types/workspace';
import { readFile } from '../../utils/api';
import {
  isDiagramFile,
  isExcalidrawFile,
  isMermaidFile,
  resolveDiagramEmbedTarget,
} from '../../utils/diagramFiles';
import {
  DiagramTheme,
  renderMermaidSvg,
  exportMermaidToPngBase64,
  svgStringToPngBase64,
  copyPngBase64ToClipboard,
  saveExportedPng,
} from '../../utils/mermaidRenderer';
import { renderExcalidrawContentToSvg } from '../../utils/excalidrawFormat';
import { DiagramLightboxModal } from './DiagramLightboxModal';

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseWidthHint(rawTarget: string): number | null {
  const parts = rawTarget.split('|');
  if (parts.length < 2) return null;
  const candidate = parts[parts.length - 1].trim();
  const match = candidate.match(/^(\d{2,4})(?:x\d{2,4})?(?:px)?$/i);
  if (!match) return null;
  const w = Number(match[1]);
  return Number.isFinite(w) && w >= 80 && w <= 2400 ? w : null;
}

function stripMarkdownDestinationWrappers(dest: string): string {
  let out = dest.trim();
  if (out.startsWith('<') && out.endsWith('>')) {
    out = out.slice(1, -1).trim();
  } else {
    // Strip optional title `"title"` after whitespace when not angle-bracketed
    const spaceIdx = out.search(/\s+["']/);
    if (spaceIdx > 0) {
      out = out.slice(0, spaceIdx).trim();
    }
  }
  return out;
}

/**
 * Converts Markdown image embeds (`![alt](diagram.excalidraw)`) and Obsidian
 * wikilink embeds (`![[diagram.excalidraw]]`, `![[flow.mmd|600]]`) targeting
 * Mermaid or Excalidraw files into `<div data-diagram-embed="..."></div>`
 * placeholders so TipTap renders live SVG previews while serializing back
 * to the exact original syntax.
 */
export function preprocessDiagramEmbeds(markdown: string): string {
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar = '';

  const wikilinkEmbedRe = /!\[\[([^\]]+)\]\]/g;
  const mdImageEmbedRe = /!\[([^\]]*)\]\(([^)\n]+)\)/g;

  const outLines: string[] = [];

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      outLines.push(line);
      continue;
    }
    if (inFence) {
      outLines.push(line);
      continue;
    }

    // Split by inline code spans so backticked examples remain untouched
    const parts = line.split(/(`[^`]*`)/g);
    let replacedAny = false;

    const rebuilt = parts
      .map((part, idx) => {
        if (idx % 2 === 1) return part;

        let next = part.replace(wikilinkEmbedRe, (fullMatch, inner: string) => {
          const targetPart = inner.split('|')[0].split('#')[0].trim();
          if (!isDiagramFile(targetPart)) return fullMatch;
          replacedAny = true;
          const width = parseWidthHint(inner);
          const widthAttr = width ? ` data-width="${width}"` : '';
          return `<div data-diagram-embed="wikilink" data-raw="${escapeAttr(fullMatch)}" data-target="${escapeAttr(targetPart)}"${widthAttr}></div>`;
        });

        next = next.replace(mdImageEmbedRe, (fullMatch, alt: string, dest: string) => {
          const targetPart = stripMarkdownDestinationWrappers(dest).split('#')[0].trim();
          if (!isDiagramFile(targetPart)) return fullMatch;
          replacedAny = true;
          const altAttr = alt ? ` data-alt="${escapeAttr(alt)}"` : '';
          return `<div data-diagram-embed="markdown" data-raw="${escapeAttr(fullMatch)}" data-target="${escapeAttr(targetPart)}"${altAttr}></div>`;
        });

        return next;
      })
      .join('');

    if (replacedAny && rebuilt.trim().startsWith('<div data-diagram-embed=')) {
      outLines.push('', rebuilt.trim(), '');
    } else {
      outLines.push(rebuilt);
    }
  }

  return outLines.join('\n');
}

export interface DiagramEmbedOptions {
  getCurrentFilePath: () => string;
  getWorkspaceTree: () => FileNode | null;
  onOpenFile?: (path: string) => void;
}

const DiagramEmbedNodeView: React.FC<NodeViewProps> = ({ node, extension }) => {
  const options = extension.options as DiagramEmbedOptions;
  const target: string = node.attrs.target || '';
  const alt: string = node.attrs.alt || '';
  const widthHint: number | null = node.attrs.width ? Number(node.attrs.width) : null;

  const [theme, setTheme] = useState<DiagramTheme>('dark');
  const [svg, setSvg] = useState<string>('');
  const [rawMermaidSource, setRawMermaidSource] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const [copiedPng, setCopiedPng] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<{ text: string; isError?: boolean } | null>(null);

  const showStatus = (text: string, isError = false) => {
    setStatusNote({ text, isError });
    window.setTimeout(() => {
      setStatusNote((cur) => (cur?.text === text ? null : cur));
    }, isError ? 3500 : 1800);
  };

  const currentFilePath = options.getCurrentFilePath?.() || '';
  const workspaceTree = options.getWorkspaceTree?.() || null;

  const resolvedPath = useMemo(
    () => resolveDiagramEmbedTarget(workspaceTree, currentFilePath, target),
    [workspaceTree, currentFilePath, target]
  );

  const diagramKind: 'excalidraw' | 'mermaid' = isExcalidrawFile(resolvedPath || target)
    ? 'excalidraw'
    : 'mermaid';

  // Auto-refresh when the referenced diagram file is saved inside the app or externally
  useEffect(() => {
    if (!resolvedPath) return;

    const handleDiagramSaved = (e: Event) => {
      const detail = (e as CustomEvent<{ path?: string }>).detail;
      if (!detail?.path || detail.path === resolvedPath) {
        setReloadTick((t) => t + 1);
      }
    };
    window.addEventListener('agy:diagram-file-saved', handleDiagramSaved);

    return () => {
      window.removeEventListener('agy:diagram-file-saved', handleDiagramSaved);
    };
  }, [resolvedPath]);

  // Load and render diagram file to SVG
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!resolvedPath) {
        setLoading(false);
        setSvg('');
        setError(`File not found: ${target}`);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const fileContent = await readFile(resolvedPath);
        if (cancelled) return;

        if (isMermaidFile(resolvedPath)) {
          setRawMermaidSource(fileContent);
          if (!fileContent.trim()) {
            setSvg('');
            setError('Empty Mermaid diagram');
          } else {
            const res = await renderMermaidSvg(fileContent, theme);
            if (!cancelled) setSvg(res.svg);
          }
        } else if (isExcalidrawFile(resolvedPath)) {
          setRawMermaidSource(undefined);
          const rendered = await renderExcalidrawContentToSvg(fileContent, resolvedPath, theme);
          if (!cancelled) {
            if (!rendered) {
              setSvg('');
              setError('Empty Excalidraw canvas');
            } else {
              setSvg(rendered);
            }
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setSvg('');
          setError(err?.message || `Could not render ${resolvedPath}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [resolvedPath, target, theme, reloadTick]);

  const handleOpenInTab = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (resolvedPath && options.onOpenFile) {
      options.onOpenFile(resolvedPath);
    }
  };

  const displayName = alt || (resolvedPath ? resolvedPath.split('/').pop() : target) || target;

  const buildEmbedPngBase64 = async (): Promise<string> => {
    if (diagramKind === 'mermaid' && rawMermaidSource) {
      return exportMermaidToPngBase64(rawMermaidSource, theme);
    }
    return svgStringToPngBase64(svg, theme === 'dark' ? '#18181b' : '#ffffff', 2);
  };

  const handleCopyPng = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!svg) return;
    try {
      const pngBase64 = await buildEmbedPngBase64();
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
    if (!svg) return;
    try {
      const baseName = displayName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'diagram';
      const pngBase64 = await buildEmbedPngBase64();
      const saved = await saveExportedPng(`${baseName}.png`, pngBase64);
      if (saved) showStatus('Saved PNG');
    } catch (err: any) {
      showStatus(err?.message || 'Download PNG failed', true);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      contentEditable={false}
      className="my-4 rounded-xl border border-zinc-800 bg-zinc-900/70 overflow-hidden shadow-sm select-none"
      style={widthHint ? { maxWidth: `${widthHint}px` } : undefined}
    >
      {/* Embed Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900 border-b border-zinc-800/90 text-xs gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {diagramKind === 'excalidraw' ? (
            <PenTool className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          ) : (
            <Workflow className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          )}
          <span className="truncate font-medium text-zinc-200" title={resolvedPath || target}>
            {displayName}
          </span>
          <span className="hidden sm:inline text-[10px] font-mono text-zinc-500 truncate">
            {resolvedPath || target}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={`Switch embed preview to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
          >
            {theme === 'dark' ? (
              <Moon className="w-3 h-3 text-blue-400" />
            ) : (
              <Sun className="w-3 h-3 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            title="Refresh Diagram Preview"
            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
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
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsLightboxOpen(true);
                }}
                title="Open fullscreen zoom & pan viewer"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Zoom</span>
              </button>
            </>
          )}

          {resolvedPath && options.onOpenFile && (
            <button
              type="button"
              onClick={handleOpenInTab}
              title={`Open ${resolvedPath} in tab`}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600/90 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open</span>
            </button>
          )}
        </div>
      </div>

      {/* Rendered Diagram Preview */}
      <div
        onClick={() => {
          if (svg) setIsLightboxOpen(true);
        }}
        onDoubleClick={handleOpenInTab}
        title={svg ? 'Click to zoom · Double-click to open in tab' : undefined}
        className={`group relative p-4 flex items-center justify-center overflow-x-auto min-h-[96px] transition-colors ${
          svg ? 'cursor-zoom-in' : 'cursor-pointer'
        } ${theme === 'dark' ? 'bg-[#121215]' : 'bg-white'}`}
      >
        {loading && !svg ? (
          <span className="text-xs text-zinc-500">Loading diagram…</span>
        ) : svg ? (
          <>
            <div
              className="max-w-full agy-embedded-diagram-svg"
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
        ) : (
          <div className="flex items-center gap-2 text-xs text-amber-300/90 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error || `Unable to preview ${target}`}</span>
          </div>
        )}
      </div>

      <DiagramLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        title={displayName}
        kind={diagramKind}
        svg={svg}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        mermaidCode={rawMermaidSource}
      />
    </NodeViewWrapper>
  );
};

export const DiagramEmbed = Node.create<DiagramEmbedOptions>({
  name: 'diagramEmbed',
  group: 'block',
  atom: true,
  selectable: true,

  addOptions() {
    return {
      getCurrentFilePath: () => '',
      getWorkspaceTree: () => null,
      onOpenFile: undefined,
    };
  },

  addAttributes() {
    return {
      syntax: {
        default: 'markdown',
        parseHTML: (el) => el.getAttribute('data-diagram-embed') || 'markdown',
        renderHTML: (attrs) => ({ 'data-diagram-embed': attrs.syntax }),
      },
      raw: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-raw') || '',
        renderHTML: (attrs) => ({ 'data-raw': attrs.raw }),
      },
      target: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-target') || '',
        renderHTML: (attrs) => ({ 'data-target': attrs.target }),
      },
      alt: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-alt') || '',
        renderHTML: (attrs) => (attrs.alt ? { 'data-alt': attrs.alt } : {}),
      },
      width: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-width') || null,
        renderHTML: (attrs) => (attrs.width ? { 'data-width': attrs.width } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-diagram-embed]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DiagramEmbedNodeView);
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const raw = node.attrs.raw || `![](${node.attrs.target || ''})`;
          state.write(raw);
          state.closeBlock(node);
        },
        parse: {
          // Handled via preprocessDiagramEmbeds before TipTap parses markdown
        },
      },
    };
  },
});
