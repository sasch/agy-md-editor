import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  X,
  Sun,
  Moon,
  FileText,
  FileCode2,
  FoldVertical,
  SlidersHorizontal,
  Heading,
} from 'lucide-react';
import {
  PrintSettings,
  PrintPaperSize,
  PrintMargins,
  PrintFontScale,
  FONT_SCALE_PX,
  MARGIN_MM,
  loadPrintSettings,
  savePrintSettings,
  getPaperDimensionsMm,
  buildDynamicPageCss,
  getNoteDisplayTitle,
  renderDocumentForPrint,
  RenderedPrintNote,
  FrontmatterEntry,
} from '../../utils/printNote';
import { FileNode } from '../../types/workspace';
import { isDiagramFile } from '../../utils/diagramFiles';

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  filePath: string;
  content: string;
  isRawMode: boolean;
  workspaceTree?: FileNode | null;
}

interface PrintDocumentContentProps {
  theme: 'light' | 'dark';
  fontSizePx: number;
  includeHeader: boolean;
  noteTitle: string;
  formattedDate: string;
  includeFrontmatter: boolean;
  frontmatterEntries: FrontmatterEntry[];
  printRawSource: boolean;
  rawContent: string;
  renderedHtml: string;
}

const PrintDocumentContent: React.FC<PrintDocumentContentProps> = ({
  theme,
  fontSizePx,
  includeHeader,
  noteTitle,
  formattedDate,
  includeFrontmatter,
  frontmatterEntries,
  printRawSource,
  rawContent,
  renderedHtml,
}) => {
  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('a')) {
      e.preventDefault();
    }
  };

  return (
    <div
      onClick={handlePreviewClick}
      className={`agy-print-doc ${theme === 'dark' ? 'agy-print-dark' : 'agy-print-light'}`}
      style={{ fontSize: `${fontSizePx}px` }}
    >
      {includeHeader && (
        <div className="agy-print-doc-header">
          <span className="agy-print-doc-title">{noteTitle}</span>
          <span className="agy-print-doc-date">{formattedDate}</span>
        </div>
      )}

      {!printRawSource && includeFrontmatter && frontmatterEntries.length > 0 && (
        <div className="agy-print-frontmatter">
          <div className="agy-print-frontmatter-title">Document Properties</div>
          <div className="agy-print-frontmatter-grid">
            {frontmatterEntries.map((entry, idx) => (
              <React.Fragment key={`${entry.key}-${idx}`}>
                <span className="agy-print-frontmatter-key">{entry.key}</span>
                <span className="agy-print-frontmatter-val">{entry.value || '—'}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {printRawSource ? (
        <pre className="agy-print-raw">{rawContent}</pre>
      ) : (
        <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
      )}
    </div>
  );
};

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  isOpen,
  onClose,
  filePath,
  content,
  isRawMode,
  workspaceTree = null,
}) => {
  const [settings, setSettings] = useState<PrintSettings>(loadPrintSettings);

  // Re-load saved preferences each time the modal opens
  useEffect(() => {
    if (isOpen) {
      setSettings(loadPrintSettings());
    }
  }, [isOpen]);

  const updateSettings = useCallback((patch: Partial<PrintSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      savePrintSettings(next);
      return next;
    });
  }, []);

  const isStandaloneDiagram = useMemo(() => isDiagramFile(filePath), [filePath]);
  const effectiveRawSource = !isStandaloneDiagram && isRawMode && settings.printRawSource;

  const [rendered, setRendered] = useState<RenderedPrintNote>({
    html: '',
    frontmatterEntries: [],
    hasFrontmatter: false,
    hasFoldedSections: false,
  });

  useEffect(() => {
    if (!isOpen) {
      setRendered({
        html: '',
        frontmatterEntries: [],
        hasFrontmatter: false,
        hasFoldedSections: false,
      });
      return;
    }

    let cancelled = false;
    renderDocumentForPrint(
      content,
      filePath,
      !effectiveRawSource && settings.respectFoldedSections,
      settings.theme,
      workspaceTree
    )
      .then((res) => {
        if (!cancelled) {
          setRendered(res);
        }
      })
      .catch((err) => {
        console.error('Failed to render document for print:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    content,
    filePath,
    effectiveRawSource,
    settings.respectFoldedSections,
    settings.theme,
    workspaceTree,
  ]);

  const noteTitle = useMemo(() => getNoteDisplayTitle(filePath), [filePath]);

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [isOpen]);

  // Inject dynamic @page rules and dark-page body class while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const styleId = 'agy-dynamic-print-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildDynamicPageCss(settings);

    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('agy-print-theme-dark', isDark);
    document.body.classList.toggle('agy-print-theme-dark', isDark);

    return () => {
      document.documentElement.classList.remove('agy-print-theme-dark');
      document.body.classList.remove('agy-print-theme-dark');
      const existing = document.getElementById(styleId);
      if (existing) {
        existing.remove();
      }
    };
  }, [isOpen, settings]);

  const handlePrint = useCallback(() => {
    const previousTitle = document.title;
    document.title = noteTitle;

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };

    window.addEventListener('afterprint', restoreTitle);

    // Defer one animation frame so dynamic @page styles and portal content settle
    requestAnimationFrame(() => {
      window.print();
      // Fallback in case the embedded webview closes the dialog without firing afterprint
      setTimeout(restoreTitle, 1500);
    });
  }, [noteTitle]);

  // Keyboard handling while modal is open: Esc closes, Ctrl+P triggers print
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        handlePrint();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose, handlePrint]);

  if (!isOpen) return null;

  const { widthMm, heightMm } = getPaperDimensionsMm(settings.paperSize, settings.orientation);
  // Scale preview sheet cleanly in pixels (~3.25px per mm) while keeping exact aspect ratio
  const previewScale = settings.orientation === 'landscape' ? 3.0 : 3.45;
  const sheetWidthPx = Math.round(widthMm * previewScale);
  const sheetMinHeightPx = Math.round(heightMm * previewScale);
  const sheetPaddingPx = Math.round(MARGIN_MM[settings.margins] * previewScale);
  const fontSizePx = FONT_SCALE_PX[settings.fontScale];

  const docProps: PrintDocumentContentProps = {
    theme: settings.theme,
    fontSizePx,
    includeHeader: settings.includeHeader,
    noteTitle,
    formattedDate,
    includeFrontmatter: settings.includeFrontmatter,
    frontmatterEntries: rendered.frontmatterEntries,
    printRawSource: effectiveRawSource,
    rawContent: content,
    renderedHtml: rendered.html,
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-6xl h-[90vh] bg-zinc-900 border border-zinc-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Modal Header */}
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0 bg-zinc-900">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                <Printer className="w-4 h-4 text-blue-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-100 leading-tight">
                  Print / Save as PDF
                </h2>
                <p className="text-[11px] text-zinc-400 truncate font-mono">{filePath}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save as PDF</span>
              </button>
              <button
                onClick={onClose}
                title="Close (Esc)"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact Print Settings Bar */}
          <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/95 flex flex-col gap-2 shrink-0 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {/* Theme toggle */}
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400 text-[11px]">Theme</span>
                <div className="inline-flex rounded-md bg-zinc-800 p-0.5 border border-zinc-700/70">
                  <button
                    type="button"
                    onClick={() => updateSettings({ theme: 'light' })}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                      settings.theme === 'light'
                        ? 'bg-zinc-100 text-zinc-900 shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ theme: 'dark' })}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                      settings.theme === 'dark'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              {/* Paper size */}
              <label className="flex items-center gap-1.5">
                <span className="text-zinc-400 text-[11px]">Paper</span>
                <select
                  value={settings.paperSize}
                  onChange={(e) =>
                    updateSettings({ paperSize: e.target.value as PrintPaperSize })
                  }
                  className="rounded-md bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-blue-500"
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="Letter">Letter (8.5 × 11 in)</option>
                </select>
              </label>

              {/* Orientation */}
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400 text-[11px]">Orientation</span>
                <div className="inline-flex rounded-md bg-zinc-800 p-0.5 border border-zinc-700/70">
                  <button
                    type="button"
                    onClick={() => updateSettings({ orientation: 'portrait' })}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                      settings.orientation === 'portrait'
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Portrait
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ orientation: 'landscape' })}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                      settings.orientation === 'landscape'
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Landscape
                  </button>
                </div>
              </div>

              {/* Margins */}
              <label className="flex items-center gap-1.5">
                <span className="text-zinc-400 text-[11px]">Margins</span>
                <select
                  value={settings.margins}
                  onChange={(e) => updateSettings({ margins: e.target.value as PrintMargins })}
                  className="rounded-md bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-blue-500"
                >
                  <option value="narrow">Narrow (10 mm)</option>
                  <option value="normal">Normal (18 mm)</option>
                  <option value="wide">Wide (26 mm)</option>
                </select>
              </label>

              {/* Font scale */}
              <label className="flex items-center gap-1.5">
                <span className="text-zinc-400 text-[11px]">Font</span>
                <select
                  value={settings.fontScale}
                  onChange={(e) =>
                    updateSettings({ fontScale: e.target.value as PrintFontScale })
                  }
                  className="rounded-md bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-blue-500"
                >
                  <option value="compact">Compact</option>
                  <option value="normal">Normal</option>
                  <option value="large">Large</option>
                </select>
              </label>
            </div>

            {/* Content Toggles Row */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 border-t border-zinc-800/80">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.includeHeader}
                  onChange={(e) => updateSettings({ includeHeader: e.target.checked })}
                  className="rounded border-zinc-600 bg-zinc-800 accent-blue-500"
                />
                <Heading className="w-3 h-3 text-zinc-400" />
                <span>Include title &amp; date header</span>
              </label>

              {rendered.hasFrontmatter && !effectiveRawSource && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.includeFrontmatter}
                    onChange={(e) =>
                      updateSettings({ includeFrontmatter: e.target.checked })
                    }
                    className="rounded border-zinc-600 bg-zinc-800 accent-blue-500"
                  />
                  <SlidersHorizontal className="w-3 h-3 text-zinc-400" />
                  <span>Include frontmatter</span>
                </label>
              )}

              {isRawMode && !isStandaloneDiagram && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.printRawSource}
                    onChange={(e) => updateSettings({ printRawSource: e.target.checked })}
                    className="rounded border-zinc-600 bg-zinc-800 accent-blue-500"
                  />
                  <FileCode2 className="w-3 h-3 text-amber-400" />
                  <span>Print raw Markdown source</span>
                </label>
              )}

              {rendered.hasFoldedSections && !effectiveRawSource && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.respectFoldedSections}
                    onChange={(e) =>
                      updateSettings({ respectFoldedSections: e.target.checked })
                    }
                    className="rounded border-zinc-600 bg-zinc-800 accent-blue-500"
                  />
                  <FoldVertical className="w-3 h-3 text-blue-400" />
                  <span>Respect folded sections</span>
                </label>
              )}

              <span className="ml-auto text-[11px] text-zinc-500 hidden md:inline-flex items-center gap-1">
                <FileText className="w-3 h-3" />
                <span>Tip: select "Save as PDF" or "Print to File" in the OS print dialog</span>
              </span>
            </div>
          </div>

          {/* Live Paper-Sheet Preview Canvas */}
          <div className="flex-1 overflow-auto bg-zinc-950/90 p-6 flex justify-center items-start">
            <div
              className={`rounded-sm shadow-2xl ring-1 transition-colors select-text ${
                settings.theme === 'dark'
                  ? 'bg-[#18181b] ring-zinc-700/80'
                  : 'bg-white ring-black/15'
              }`}
              style={{
                width: `${sheetWidthPx}px`,
                maxWidth: '100%',
                minHeight: `${sheetMinHeightPx}px`,
                padding: `${sheetPaddingPx}px`,
                boxSizing: 'border-box',
              }}
            >
              <PrintDocumentContent {...docProps} />
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated print-only portal mounted directly in <body> for clean multi-page pagination */}
      {createPortal(
        <div className="agy-print-portal">
          <PrintDocumentContent {...docProps} />
        </div>,
        document.body
      )}
    </>
  );
};
