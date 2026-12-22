import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, BinaryFiles, AppState } from '@excalidraw/excalidraw/types';
import {
  Eye,
  Pencil,
  FileCode2,
  Sun,
  Moon,
  Copy,
  Download,
  Image as ImageIcon,
  ImageDown,
  Save,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { RawMarkdownEditor } from './RawMarkdownEditor';
import { ToastVariant } from '../Common/Toast';
import {
  ParsedExcalidrawDocument,
  ExcalidrawSceneElement,
  parseExcalidrawContent,
  serializeExcalidrawDocument,
  computeExcalidrawSceneSignature,
  exportSceneToSvgString,
  exportSceneToPngBase64,
} from '../../utils/excalidrawFormat';
import {
  saveExportedSvg,
  saveExportedPng,
  copySvgToClipboard,
  copyPngBase64ToClipboard,
} from '../../utils/mermaidRenderer';
import { getDiagramDisplayName } from '../../utils/diagramFiles';

export type ExcalidrawViewMode = 'view' | 'edit' | 'raw';

interface ExcalidrawEditorProps {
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

export const ExcalidrawEditor: React.FC<ExcalidrawEditorProps> = ({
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
  const [mode, setMode] = useState<ExcalidrawViewMode>('view');
  const [rawText, setRawText] = useState(content);

  // Parse initial document safely
  const initialParse = useMemo(() => {
    try {
      return { doc: parseExcalidrawContent(content, filePath), error: null as string | null };
    } catch (err: any) {
      return { doc: null, error: err?.message || 'Failed to parse Excalidraw file.' };
    }
    // Intentionally keyed only on filePath (external updates handled in effect below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filePath]);

  const [parseError, setParseError] = useState<string | null>(initialParse.error);
  const parsedDocRef = useRef<ParsedExcalidrawDocument | null>(initialParse.doc);

  const [canvasTheme, setCanvasTheme] = useState<'dark' | 'light'>(() => {
    const savedTheme = initialParse.doc?.appState?.theme;
    return savedTheme === 'light' ? 'light' : 'dark';
  });

  const excalidrawAPIRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const lastSerializedRef = useRef<string>(content);
  const lastBaselineSigRef = useRef<string>(
    initialParse.doc
      ? computeExcalidrawSceneSignature(
          initialParse.doc.elements,
          { ...initialParse.doc.appState, theme: initialParse.doc.appState?.theme ?? 'dark' },
          initialParse.doc.files
        )
      : ''
  );
  // Ignore spurious Excalidraw onChange emissions right after mount/scene load
  const ignoreChangesUntilRef = useRef<number>(Date.now() + 350);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const autoSaveRef = useRef(autoSave);
  autoSaveRef.current = autoSave;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;
  const filePathRef = useRef(filePath);
  filePathRef.current = filePath;

  // Keep latest scene snapshot for exports even if user hasn't edited yet
  const sceneSnapshotRef = useRef<{
    elements: readonly ExcalidrawSceneElement[];
    appState: Partial<AppState> & Record<string, any>;
    files: BinaryFiles;
  }>({
    elements: initialParse.doc?.elements ?? [],
    appState: initialParse.doc?.appState ?? {},
    files: initialParse.doc?.files ?? {},
  });

  // Sync external file updates (e.g. from filesystem watcher when not dirty)
  useEffect(() => {
    if (content === lastSerializedRef.current) return;
    lastSerializedRef.current = content;
    setRawText(content);

    try {
      const nextParsed = parseExcalidrawContent(content, filePath);
      parsedDocRef.current = nextParsed;
      setParseError(null);
      sceneSnapshotRef.current = {
        elements: nextParsed.elements,
        appState: nextParsed.appState,
        files: nextParsed.files,
      };
      lastBaselineSigRef.current = computeExcalidrawSceneSignature(
        nextParsed.elements,
        { ...nextParsed.appState, theme: nextParsed.appState?.theme ?? canvasTheme },
        nextParsed.files
      );
      if (excalidrawAPIRef.current) {
        ignoreChangesUntilRef.current = Date.now() + 300;
        excalidrawAPIRef.current.updateScene({
          elements: nextParsed.elements as any,
          appState: {
            ...nextParsed.appState,
            theme: nextParsed.appState?.theme === 'light' ? 'light' : canvasTheme,
          } as any,
        });
        if (nextParsed.files && Object.keys(nextParsed.files).length > 0) {
          excalidrawAPIRef.current.addFiles(Object.values(nextParsed.files));
        }
      }
    } catch (err: any) {
      setParseError(err?.message || 'Failed to parse updated Excalidraw content.');
    }
  }, [content, filePath, canvasTheme]);

  // Debounced auto-save when enabled
  const [changeTick, setChangeTick] = useState(0);
  useEffect(() => {
    if (!autoSave || autoSaveMode !== 'debounce' || !isDirty || filePath.startsWith('untitled-')) return;
    const timer = window.setTimeout(() => {
      if (isDirtyRef.current && !filePathRef.current.startsWith('untitled-')) {
        onSaveRef.current(lastSerializedRef.current);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [changeTick, isDirty, autoSave, autoSaveMode, filePath]);

  // Save on unmount (tab switch/close) if dirty & auto-save is enabled
  useEffect(() => {
    return () => {
      if (autoSaveRef.current && isDirtyRef.current && !filePathRef.current.startsWith('untitled-')) {
        onSaveRef.current(lastSerializedRef.current);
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
        onSaveRef.current(lastSerializedRef.current);
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [autoSaveMode]);

  const handleSceneChange = useCallback(
    (
      elements: readonly ExcalidrawSceneElement[],
      appState: AppState,
      files: BinaryFiles
    ) => {
      sceneSnapshotRef.current = { elements, appState, files };

      // Never mark dirty while in View mode or during initial mount settle window
      if (modeRef.current !== 'edit' || Date.now() < ignoreChangesUntilRef.current) {
        return;
      }

      const nextSig = computeExcalidrawSceneSignature(elements, appState, files);
      if (nextSig === lastBaselineSigRef.current) {
        return;
      }

      lastBaselineSigRef.current = nextSig;
      const baseDoc = parsedDocRef.current;
      if (!baseDoc) return;

      const serialized = serializeExcalidrawDocument(baseDoc, elements, appState, files);
      // Keep rawSource updated so subsequent edits preserve the latest Obsidian text sections
      parsedDocRef.current = {
        ...baseDoc,
        elements: elements.filter((e) => e && !e.isDeleted),
        appState,
        files,
        rawSource: serialized,
        wasEmpty: false,
      };
      lastSerializedRef.current = serialized;
      setRawText(serialized);
      onContentChangeRef.current(serialized);
      setChangeTick((t) => t + 1);
    },
    []
  );

  const handleSwitchMode = (nextMode: ExcalidrawViewMode) => {
    if (nextMode === mode) return;

    // When leaving Raw mode, re-parse edits into the canvas
    if (mode === 'raw') {
      try {
        const reparsed = parseExcalidrawContent(rawText, filePath);
        parsedDocRef.current = reparsed;
        setParseError(null);
        sceneSnapshotRef.current = {
          elements: reparsed.elements,
          appState: reparsed.appState,
          files: reparsed.files,
        };
        lastBaselineSigRef.current = computeExcalidrawSceneSignature(
          reparsed.elements,
          { ...reparsed.appState, theme: canvasTheme },
          reparsed.files
        );
        ignoreChangesUntilRef.current = Date.now() + 300;
      } catch (err: any) {
        onToast?.(err?.message || 'Fix invalid JSON/Markdown before switching back to canvas', 'error');
        return;
      }
    }

    // When entering Edit mode, sync baseline signature so unlocking Edit doesn't mark dirty
    if (nextMode === 'edit') {
      const snap = sceneSnapshotRef.current;
      lastBaselineSigRef.current = computeExcalidrawSceneSignature(
        snap.elements,
        { ...snap.appState, theme: canvasTheme },
        snap.files
      );
      ignoreChangesUntilRef.current = Date.now() + 200;
    }

    setMode(nextMode);
  };

  const handleToggleTheme = () => {
    const nextTheme = canvasTheme === 'dark' ? 'light' : 'dark';
    setCanvasTheme(nextTheme);
    // Avoid marking file dirty purely from toggling preview theme in View mode
    if (mode === 'view') {
      ignoreChangesUntilRef.current = Date.now() + 250;
    }
    if (excalidrawAPIRef.current) {
      excalidrawAPIRef.current.updateScene({
        appState: { theme: nextTheme },
      });
    }
  };

  const handleRawChange = (nextRaw: string) => {
    setRawText(nextRaw);
    lastSerializedRef.current = nextRaw;
    onContentChange(nextRaw);
    setChangeTick((t) => t + 1);
  };

  const handleSaveClick = () => {
    onSave(lastSerializedRef.current);
  };

  const getActiveExportScene = () => {
    const api = excalidrawAPIRef.current;
    if (api) {
      return {
        elements: api.getSceneElements() as readonly ExcalidrawSceneElement[],
        appState: api.getAppState(),
        files: api.getFiles(),
      };
    }
    return sceneSnapshotRef.current;
  };

  const handleCopySvg = async () => {
    try {
      const { elements, appState, files } = getActiveExportScene();
      if (!elements.some((el) => el && !el.isDeleted)) {
        onToast?.('Canvas is empty', 'error');
        return;
      }
      const svg = await exportSceneToSvgString(elements, appState, files, canvasTheme);
      await copySvgToClipboard(svg);
      onToast?.('Copied Excalidraw SVG to clipboard');
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to copy SVG', 'error');
    }
  };

  const handleCopyPng = async () => {
    try {
      const { elements, appState, files } = getActiveExportScene();
      if (!elements.some((el) => el && !el.isDeleted)) {
        onToast?.('Canvas is empty', 'error');
        return;
      }
      const pngBase64 = await exportSceneToPngBase64(elements, appState, files, canvasTheme);
      await copyPngBase64ToClipboard(pngBase64);
      onToast?.('Copied Excalidraw PNG to clipboard');
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to copy PNG', 'error');
    }
  };

  const handleExportSvg = async () => {
    try {
      const { elements, appState, files } = getActiveExportScene();
      if (!elements.some((el) => el && !el.isDeleted)) {
        onToast?.('Canvas is empty', 'error');
        return;
      }
      const base = getDiagramDisplayName(filePath);
      const svg = await exportSceneToSvgString(elements, appState, files, canvasTheme);
      const saved = await saveExportedSvg(`${base}.svg`, svg);
      if (saved) onToast?.(`Exported ${base}.svg`);
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to export SVG', 'error');
    }
  };

  const handleExportPng = async () => {
    try {
      const { elements, appState, files } = getActiveExportScene();
      if (!elements.some((el) => el && !el.isDeleted)) {
        onToast?.('Canvas is empty', 'error');
        return;
      }
      const base = getDiagramDisplayName(filePath);
      const pngBase64 = await exportSceneToPngBase64(elements, appState, files, canvasTheme);
      const saved = await saveExportedPng(`${base}.png`, pngBase64);
      if (saved) onToast?.(`Exported ${base}.png`);
    } catch (err: any) {
      onToast?.(err?.message || 'Failed to export PNG', 'error');
    }
  };

  const formatBadge = useMemo(() => {
    const fmt = parsedDocRef.current?.format;
    if (fmt === 'obsidian-compressed') return 'Obsidian · compressed';
    if (fmt === 'obsidian-json') return 'Obsidian · json';
    return 'Excalidraw';
  }, [parseError, mode]);

  // Initial data for Excalidraw mount (re-mounted cleanly when returning from Raw mode)
  const initialData = useMemo(() => {
    const doc = parsedDocRef.current;
    if (!doc) return undefined;
    return {
      elements: doc.elements as any,
      appState: {
        ...doc.appState,
        theme: canvasTheme,
      },
      files: doc.files,
      scrollToContent: true,
    };
    // Recompute only when switching away from raw or file changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filePath, mode === 'raw']);

  return (
    <div className="flex flex-col h-full bg-workspace-bg text-workspace-text select-none">
      {/* Excalidraw Toolbar */}
      <div className="h-10 px-3 bg-workspace-bg border-b border-workspace-border flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
        {/* Left: Mode switcher */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-md bg-workspace-surface p-0.5 border border-workspace-border text-xs">
            <button
              type="button"
              onClick={() => handleSwitchMode('view')}
              title="Safe View Mode (pan & zoom without accidental edits)"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                mode === 'view'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('edit')}
              title="Unlock Full Interactive Excalidraw Editor"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('raw')}
              title="Inspect Raw JSON / Obsidian Markdown Source"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                mode === 'raw'
                  ? 'bg-zinc-700 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Raw</span>
            </button>
          </div>

          <span className="hidden lg:inline text-[11px] font-mono text-indigo-300/90 bg-indigo-500/10 border border-indigo-500/25 px-1.5 py-0.5 rounded">
            {formatBadge}
          </span>
        </div>

        {/* Center/Right: Theme, Export, Save */}
        <div className="flex items-center gap-1 shrink-0">
          {mode !== 'raw' && !parseError && (
            <>
              <button
                type="button"
                onClick={handleToggleTheme}
                title={`Switch Excalidraw canvas to ${canvasTheme === 'dark' ? 'Light' : 'Dark'} theme`}
                className="flex items-center gap-1 px-2 py-1 rounded bg-workspace-surface hover:bg-workspace-border text-xs text-zinc-300 transition-colors"
              >
                {canvasTheme === 'dark' ? (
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

              <span className="mx-1 h-4 w-px bg-workspace-border" />

              <button
                type="button"
                onClick={handleCopyPng}
                title="Copy PNG Image to Clipboard"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-200 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden lg:inline">Copy PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                title="Download as PNG"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-200 transition-colors"
              >
                <ImageDown className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden lg:inline">PNG</span>
              </button>
              <button
                type="button"
                onClick={handleCopySvg}
                title="Copy SVG to Clipboard"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-300 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Copy SVG</span>
              </button>
              <button
                type="button"
                onClick={handleExportSvg}
                title="Download as SVG"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-workspace-surface text-xs text-zinc-300 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">SVG</span>
              </button>
              <span className="mx-1 h-4 w-px bg-workspace-border" />
            </>
          )}

          <button
            type="button"
            onClick={handleSaveClick}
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

      {/* Main Excalidraw Canvas / Raw Source / Error */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {mode === 'raw' ? (
          <div className="h-full p-2" data-editor-zoom-surface="true">
            <RawMarkdownEditor
              value={rawText}
              onChange={handleRawChange}
              onSave={handleSaveClick}
              onBlur={() => {
                if (autoSave && isDirtyRef.current) {
                  onSaveRef.current(lastSerializedRef.current);
                }
              }}
              showLineNumbers={showLineNumbers}
              wordWrap={wordWrap}
              fontSize={fontSize}
            />
          </div>
        ) : parseError ? (
          <div className="h-full flex items-center justify-center p-6">
            <div className="max-w-lg w-full p-5 rounded-xl bg-red-950/80 border border-red-500/40 text-red-100 shadow-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-300 mb-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Could not parse Excalidraw file</span>
              </div>
              <p className="text-xs text-red-200/90 font-mono mb-4 break-words">{parseError}</p>
              <button
                type="button"
                onClick={() => setMode('raw')}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors"
              >
                Inspect Raw Source
              </button>
            </div>
          </div>
        ) : (
          <div
            className="w-full h-full excalidraw-host"
            style={{ isolation: 'isolate' }}
          >
            <Excalidraw
              excalidrawAPI={(api) => {
                excalidrawAPIRef.current = api;
              }}
              initialData={initialData}
              theme={canvasTheme}
              viewModeEnabled={mode === 'view'}
              onChange={handleSceneChange}
              UIOptions={{
                canvasActions: {
                  loadScene: false,
                  saveToActiveFile: false,
                  export: false,
                  saveAsImage: false,
                  changeViewBackgroundColor: true,
                  clearCanvas: true,
                  toggleTheme: false,
                },
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
