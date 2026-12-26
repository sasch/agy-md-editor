import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  Decoration,
  DecorationSet,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import {
  HighlightStyle,
  syntaxHighlighting,
  foldGutter,
  foldKeymap,
  foldAll,
  unfoldAll,
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { Copy, Scissors, ClipboardPaste, ExternalLink, TextSelect, FolderSearch, FolderOpen, Pin, Bookmark } from 'lucide-react';
import { uploadImage, openURL } from '../../utils/api';
import { resolveRelativePath } from '../../utils/path';
import {
  isWebUrl,
  isAbsoluteLocalTarget,
  tryRelativizeLocalPathToWorkspace,
  findLocalPathsInText,
} from '../../utils/localLinks';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';

export interface RawSearchResult {
  total: number;
  activeIndex: number;
  matchRatios: number[];
}

export interface RawMentionState {
  from: number;
  to: number;
  query: string;
  coords: { top: number; bottom: number; left: number };
}

export interface RawMarkdownEditorHandle {
  insertText: (text: string) => void;
  replaceRange: (from: number, to: number, text: string) => void;
  focus: () => void;
  getSelectedText: () => string;
  setSearch: (query: string, caseSensitive: boolean, activeIndex: number) => RawSearchResult;
  replaceCurrent: (replaceText: string) => RawSearchResult;
  replaceAll: (replaceText: string) => number;
  foldAll: () => void;
  unfoldAll: () => void;
  scrollToLine: (lineNumber: number) => void;
  getScrollTop: () => number;
  setScrollTop: (top: number) => void;
  getCursorPos: () => number;
  setCursorPos: (pos: number) => void;
}

interface RawSearchState {
  query: string;
  caseSensitive: boolean;
  activeIndex: number;
  matches: Array<{ from: number; to: number }>;
  decorations: DecorationSet;
}

const setRawSearchEffect = StateEffect.define<{
  query: string;
  caseSensitive: boolean;
  activeIndex: number;
}>();

const searchMatchMark = Decoration.mark({ class: 'cm-search-match' });
const searchActiveMatchMark = Decoration.mark({ class: 'cm-search-match-active' });

function computeRawSearchState(
  docText: string,
  query: string,
  caseSensitive: boolean,
  requestedIndex: number
): RawSearchState {
  if (!query) {
    return {
      query: '',
      caseSensitive,
      activeIndex: 0,
      matches: [],
      decorations: Decoration.none,
    };
  }

  const matches: Array<{ from: number; to: number }> = [];
  const haystack = caseSensitive ? docText : docText.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();

  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    matches.push({ from: idx, to: idx + query.length });
    idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
  }

  const activeIndex =
    matches.length > 0 ? ((requestedIndex % matches.length) + matches.length) % matches.length : 0;

  const ranges = matches.map((m, i) =>
    (i === activeIndex ? searchActiveMatchMark : searchMatchMark).range(m.from, m.to)
  );

  return {
    query,
    caseSensitive,
    activeIndex,
    matches,
    decorations: Decoration.set(ranges, true),
  };
}

const rawSearchField = StateField.define<RawSearchState>({
  create() {
    return {
      query: '',
      caseSensitive: false,
      activeIndex: 0,
      matches: [],
      decorations: Decoration.none,
    };
  },
  update(prev, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setRawSearchEffect)) {
        return computeRawSearchState(
          tr.newDoc.toString(),
          effect.value.query,
          effect.value.caseSensitive,
          effect.value.activeIndex
        );
      }
    }
    if (tr.docChanged && prev.query) {
      return computeRawSearchState(
        tr.newDoc.toString(),
        prev.query,
        prev.caseSensitive,
        prev.activeIndex
      );
    }
    return prev;
  },
  provide: (f) => EditorView.decorations.from(f, (s) => s.decorations),
});

interface RawMarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSave: () => void;
  onBlur?: () => void;
  onMentionStateChange?: (state: RawMentionState | null) => void;
  onMentionKeyDown?: (event: KeyboardEvent) => boolean;
  onActiveLineChange?: (line: number) => void;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  fontSize?: number;
  filePath?: string;
  workspacePath?: string;
  onOpenFile?: (path: string) => void;
  onOpenExternal?: (path: string) => void;
  canRevealInExplorer?: boolean;
  canRevealInFileManager?: boolean;
  onRevealInExplorer?: () => void;
  onRevealInFileManager?: () => void;
  canPinOrBookmark?: boolean;
  isPinned?: boolean;
  isBookmarked?: boolean;
  onTogglePinNote?: () => void;
  onBookmarkNote?: () => void;
}

// Custom dark Markdown syntax highlight palette matching WYSIWYG mode
const agyMarkdownHighlight = HighlightStyle.define([
  { tag: t.heading1, color: '#60a5fa', fontWeight: '700', fontSize: '1.25em' },
  { tag: t.heading2, color: '#2dd4bf', fontWeight: '600', fontSize: '1.15em' },
  { tag: t.heading3, color: '#a78bfa', fontWeight: '600', fontSize: '1.08em' },
  { tag: [t.heading4, t.heading5, t.heading6], color: '#c084fc', fontWeight: '600' },
  { tag: t.strong, color: '#ffffff', fontWeight: '700' },
  { tag: t.emphasis, color: '#c4b5fd', fontStyle: 'italic' },
  { tag: t.strikethrough, color: '#71717a', textDecoration: 'line-through' },
  { tag: [t.monospace, t.atom], color: '#fb7185' },
  { tag: [t.link, t.url], color: '#38bdf8', textDecoration: 'underline' },
  { tag: t.quote, color: '#94a3b8', fontStyle: 'italic' },
  { tag: t.comment, color: 'rgba(52, 211, 153, 0.78)' },
  { tag: [t.processingInstruction, t.punctuation, t.meta], color: '#71717a' },
  { tag: t.list, color: '#60a5fa' },
]);

const agyEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: '#09090b',
      color: '#e4e4e7',
      borderRadius: '0.5rem',
      border: '1px solid #27272a',
    },
    '&.cm-focused': {
      outline: 'none',
      borderColor: '#3b82f6',
    },
    '.cm-content': {
      caretColor: '#60a5fa',
      padding: '12px 16px',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#60a5fa',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(59, 130, 246, 0.28)',
    },
    '.cm-gutters': {
      backgroundColor: '#09090b',
      color: '#52525b',
      borderRight: '1px solid #27272a',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#18181b',
      color: '#a1a1aa',
    },
    '.cm-md-comment-meta': {
      color: '#71717a',
      opacity: '0.35',
      fontSize: '0.9em',
    },
    '.cm-md-comment-normal': {
      color: 'rgba(52, 211, 153, 0.82)',
    },
  },
  { dark: true }
);

type RawListKind = 'ordered' | 'bullet' | 'task';

const TASK_LIST_RE = /^(\s*)(?:[-*+]\s+\[[ xX]\]\s+)/;
const BULLET_LIST_RE = /^(\s*)(?:[-*+]\s+)(?!\[[ xX]\]\s+)/;
const ORDERED_LIST_RE = /^(\s*)(?:\d+\.\s+)/;

function detectRawListKind(lineText: string): RawListKind | null {
  if (TASK_LIST_RE.test(lineText)) return 'task';
  if (BULLET_LIST_RE.test(lineText)) return 'bullet';
  if (ORDERED_LIST_RE.test(lineText)) return 'ordered';
  return null;
}

function stripRawListPrefix(lineText: string): { indent: string; rest: string } {
  for (const re of [TASK_LIST_RE, BULLET_LIST_RE, ORDERED_LIST_RE]) {
    const match = lineText.match(re);
    if (match) {
      return { indent: match[1], rest: lineText.slice(match[0].length) };
    }
  }
  const indentMatch = lineText.match(/^(\s*)/);
  const indent = indentMatch ? indentMatch[1] : '';
  return { indent, rest: lineText.slice(indent.length) };
}

function toggleRawListType(view: EditorView, targetKind: RawListKind): boolean {
  const { doc, selection } = view.state;
  const sel = selection.main;
  const startLineNum = doc.lineAt(sel.from).number;
  const endPos = sel.to > sel.from && doc.lineAt(sel.to).from === sel.to ? sel.to - 1 : sel.to;
  const endLineNum = doc.lineAt(endPos).number;

  const lines = [];
  for (let n = startLineNum; n <= endLineNum; n++) {
    lines.push(doc.line(n));
  }

  const nonEmptyLines = lines.filter((l) => l.text.trim().length > 0);
  const targetLines = nonEmptyLines.length > 0 ? nonEmptyLines : lines;
  const allMatchTarget = targetLines.every((l) => detectRawListKind(l.text) === targetKind);

  const changes: Array<{ from: number; to: number; insert: string }> = [];
  let orderIndex = 1;

  for (const line of lines) {
    if (nonEmptyLines.length > 0 && line.text.trim().length === 0) {
      continue;
    }
    const { indent, rest } = stripRawListPrefix(line.text);
    let nextText: string;
    if (allMatchTarget) {
      nextText = `${indent}${rest}`;
    } else if (targetKind === 'ordered') {
      nextText = `${indent}${orderIndex++}. ${rest}`;
    } else if (targetKind === 'bullet') {
      nextText = `${indent}- ${rest}`;
    } else {
      nextText = `${indent}- [ ] ${rest}`;
    }
    if (nextText !== line.text) {
      changes.push({ from: line.from, to: line.to, insert: nextText });
    }
  }

  if (changes.length > 0) {
    view.dispatch({ changes });
  }
  return true;
}

const metaCommentMark = Decoration.mark({ class: 'cm-md-comment-meta' });
const normalCommentMark = Decoration.mark({ class: 'cm-md-comment-normal' });

// Highlights `<!-- gtid:... -->` very subtly and normal `<!-- ... -->` in green
const htmlCommentDecorator = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.buildDecorations(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = this.buildDecorations(update.view);
      }
    }

    buildDecorations(view: EditorView): DecorationSet {
      const ranges: any[] = [];
      const regex = /<!--([\s\S]*?)-->/g;
      for (const { from, to } of view.visibleRanges) {
        const text = view.state.doc.sliceString(from, to);
        let match: RegExpExecArray | null;
        while ((match = regex.exec(text)) !== null) {
          const start = from + match.index;
          const end = start + match[0].length;
          const inner = (match[1] || '').trim();
          const isMeta = /^(gtid|id|sync|meta):/i.test(inner);
          ranges.push((isMeta ? metaCommentMark : normalCommentMark).range(start, end));
        }
      }
      return Decoration.set(ranges, true);
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

export const RawMarkdownEditor = forwardRef<RawMarkdownEditorHandle, RawMarkdownEditorProps>(
  (
    {
      value,
      onChange,
      onSave,
      onBlur,
      onMentionStateChange,
      onMentionKeyDown,
      onActiveLineChange,
      showLineNumbers = true,
      wordWrap = true,
      fontSize,
      filePath,
      workspacePath,
      onOpenFile,
      onOpenExternal,
      canRevealInExplorer = false,
      canRevealInFileManager = false,
      onRevealInExplorer,
      onRevealInFileManager,
      canPinOrBookmark = false,
      isPinned = false,
      isBookmarked = false,
      onTogglePinNote,
      onBookmarkNote,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const suppressOnChangeRef = useRef(false);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onBlurRef = useRef(onBlur);
    const onMentionStateChangeRef = useRef(onMentionStateChange);
    const onMentionKeyDownRef = useRef(onMentionKeyDown);
    const onActiveLineChangeRef = useRef(onActiveLineChange);
    onActiveLineChangeRef.current = onActiveLineChange;
    const filePathRef = useRef(filePath);
    filePathRef.current = filePath;
    const workspacePathRef = useRef(workspacePath);
    workspacePathRef.current = workspacePath;
    const onOpenFileRef = useRef(onOpenFile);
    onOpenFileRef.current = onOpenFile;
    const onOpenExternalRef = useRef(onOpenExternal);
    onOpenExternalRef.current = onOpenExternal;

    useEffect(() => {
      onChangeRef.current = onChange;
      onSaveRef.current = onSave;
      onBlurRef.current = onBlur;
      onMentionStateChangeRef.current = onMentionStateChange;
      onMentionKeyDownRef.current = onMentionKeyDown;
    }, [onChange, onSave, onBlur, onMentionStateChange, onMentionKeyDown]);

    useImperativeHandle(ref, () => ({
      insertText: (text: string) => {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        view.focus();
      },
      replaceRange: (from: number, to: number, text: string) => {
        const view = viewRef.current;
        if (!view) return;
        const docLen = view.state.doc.length;
        const safeFrom = Math.max(0, Math.min(from, docLen));
        const safeTo = Math.max(safeFrom, Math.min(to, docLen));
        view.dispatch({
          changes: { from: safeFrom, to: safeTo, insert: text },
          selection: { anchor: safeFrom + text.length },
        });
        view.focus();
      },
      focus: () => {
        viewRef.current?.focus();
      },
      getSelectedText: () => {
        const view = viewRef.current;
        if (!view) return '';
        const { from, to } = view.state.selection.main;
        return from !== to ? view.state.doc.sliceString(from, to) : '';
      },
      setSearch: (query: string, caseSensitive: boolean, activeIndex: number) => {
        const view = viewRef.current;
        if (!view) return { total: 0, activeIndex: 0, matchRatios: [] };
        view.dispatch({
          effects: setRawSearchEffect.of({ query, caseSensitive, activeIndex }),
        });
        const next = view.state.field(rawSearchField);
        if (next.matches.length > 0) {
          const m = next.matches[next.activeIndex];
          view.dispatch({
            effects: EditorView.scrollIntoView(m.from, { y: 'center' }),
          });
        }
        const totalLines = view.state.doc.lines;
        const matchRatios = next.matches.map((m) =>
          totalLines <= 1 ? 0.5 : (view.state.doc.lineAt(m.from).number - 1) / (totalLines - 1)
        );
        return { total: next.matches.length, activeIndex: next.activeIndex, matchRatios };
      },
      replaceCurrent: (replaceText: string) => {
        const view = viewRef.current;
        if (!view) return { total: 0, activeIndex: 0, matchRatios: [] };
        const st = view.state.field(rawSearchField);
        if (st.matches.length === 0) return { total: 0, activeIndex: 0, matchRatios: [] };
        const m = st.matches[st.activeIndex];
        view.dispatch({
          changes: { from: m.from, to: m.to, insert: replaceText },
        });
        const after = view.state.field(rawSearchField);
        if (after.matches.length > 0) {
          const nextMatch = after.matches[after.activeIndex];
          view.dispatch({
            effects: EditorView.scrollIntoView(nextMatch.from, { y: 'center' }),
          });
        }
        const totalLines = view.state.doc.lines;
        const matchRatios = after.matches.map((mt) =>
          totalLines <= 1 ? 0.5 : (view.state.doc.lineAt(mt.from).number - 1) / (totalLines - 1)
        );
        return { total: after.matches.length, activeIndex: after.activeIndex, matchRatios };
      },
      replaceAll: (replaceText: string) => {
        const view = viewRef.current;
        if (!view) return 0;
        const st = view.state.field(rawSearchField);
        if (st.matches.length === 0) return 0;
        const count = st.matches.length;
        const changes = st.matches.map((m) => ({
          from: m.from,
          to: m.to,
          insert: replaceText,
        }));
        view.dispatch({ changes });
        return count;
      },
      foldAll: () => {
        if (viewRef.current) foldAll(viewRef.current);
      },
      unfoldAll: () => {
        if (viewRef.current) unfoldAll(viewRef.current);
      },
      scrollToLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 24 }),
        });
        view.focus();
      },
      getScrollTop: () => {
        return viewRef.current?.scrollDOM.scrollTop ?? 0;
      },
      setScrollTop: (top: number) => {
        if (viewRef.current) {
          viewRef.current.scrollDOM.scrollTop = top;
        }
      },
      getCursorPos: () => {
        return viewRef.current?.state.selection.main.head ?? 0;
      },
      setCursorPos: (pos: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(0, Math.min(pos, view.state.doc.length));
        view.dispatch({ selection: { anchor: clamped } });
      },
    }));

    useEffect(() => {
      if (!containerRef.current) return;

      const extensions = [
        history(),
        markdown(),
        syntaxHighlighting(agyMarkdownHighlight),
        agyEditorTheme,
        htmlCommentDecorator,
        rawSearchField,
        foldGutter({
          openText: '▾',
          closedText: '▸',
        }),
        keymap.of([
          ...foldKeymap,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !suppressOnChangeRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.selectionSet && onActiveLineChangeRef.current) {
            const line = update.state.doc.lineAt(update.state.selection.main.head).number;
            onActiveLineChangeRef.current(line);
          }
          if ((update.docChanged || update.selectionSet) && onMentionStateChangeRef.current) {
            const sel = update.state.selection.main;
            if (!sel.empty || !update.view.hasFocus) {
              onMentionStateChangeRef.current(null);
            } else {
              const pos = sel.head;
              const line = update.state.doc.lineAt(pos);
              const beforeCursor = line.text.slice(0, pos - line.from);
              const atIdx = beforeCursor.lastIndexOf('@');
              let matched: RawMentionState | null = null;
              if (atIdx !== -1) {
                const charBefore = atIdx > 0 ? beforeCursor[atIdx - 1] : '';
                const query = beforeCursor.slice(atIdx + 1);
                const validBefore = atIdx === 0 || /[\s(/]/.test(charBefore);
                const validQuery =
                  query.length <= 80 && !/[\[\]()`\n]/.test(query);
                if (validBefore && validQuery) {
                  const atPos = line.from + atIdx;
                  const coords = update.view.coordsAtPos(atPos);
                  if (coords) {
                    matched = {
                      from: atPos,
                      to: pos,
                      query,
                      coords: { top: coords.top, bottom: coords.bottom, left: coords.left },
                    };
                  }
                }
              }
              onMentionStateChangeRef.current(matched);
            }
          }
        }),
        EditorView.domEventHandlers({
          scroll: (_event, view) => {
            if (onActiveLineChangeRef.current) {
              const topBlock = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 40);
              const line = view.state.doc.lineAt(topBlock.from).number;
              onActiveLineChangeRef.current(line);
            }
          },
          blur: () => {
            onBlurRef.current?.();
          },
          keydown: (event, view) => {
            if (onMentionKeyDownRef.current && onMentionKeyDownRef.current(event)) {
              return true;
            }
            if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey) {
              if (event.code === 'Digit7') {
                event.preventDefault();
                return toggleRawListType(view, 'ordered');
              }
              if (event.code === 'Digit8') {
                event.preventDefault();
                return toggleRawListType(view, 'bullet');
              }
              if (event.code === 'Digit9') {
                event.preventDefault();
                return toggleRawListType(view, 'task');
              }
            }
            return false;
          },
          paste: (event, view) => {
            const items = event.clipboardData?.items;
            if (!items) return false;
            for (let i = 0; i < items.length; i++) {
              if (items[i].type.startsWith('image/')) {
                const file = items[i].getAsFile();
                if (file) {
                  event.preventDefault();
                  uploadImage(file)
                    .then((uploadedPath) => {
                      const imgMarkdown = `\n![${file.name || 'image'}](${uploadedPath})\n`;
                      const pos = view.state.selection.main.head;
                      view.dispatch({
                        changes: { from: pos, insert: imgMarkdown },
                        selection: { anchor: pos + imgMarkdown.length },
                      });
                    })
                    .catch((err) => console.error('Failed to paste image in raw mode', err));
                  return true;
                }
              }
            }
            return false;
          },
        }),
      ];

      if (showLineNumbers) {
        extensions.push(lineNumbers(), highlightActiveLineGutter());
      }
      if (wordWrap) {
        extensions.push(EditorView.lineWrapping);
      }

      const state = EditorState.create({
        doc: value,
        extensions,
      });

      const view = new EditorView({
        state,
        parent: containerRef.current,
      });
      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
    }, [showLineNumbers, wordWrap]);

    // Trigger CodeMirror re-measurement when editor font size changes without recreating view/history
    useEffect(() => {
      viewRef.current?.requestMeasure();
    }, [fontSize]);

    // Sync external value updates when not originating from CodeMirror itself
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (value !== current) {
        suppressOnChangeRef.current = true;
        try {
          view.dispatch({
            changes: { from: 0, to: current.length, insert: value },
          });
        } finally {
          suppressOnChangeRef.current = false;
        }
      }
    }, [value]);

    const [rawMenu, setRawMenu] = useState<{
      x: number;
      y: number;
      url?: string;
      hasSelection: boolean;
      selectedText: string;
    } | null>(null);

    const handleRawContextMenu = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const view = viewRef.current;
      if (!view) return;

      const { from, to } = view.state.selection.main;
      const hasSelection = from !== to;
      const selectedText = hasSelection ? view.state.doc.sliceString(from, to) : '';

      // Detect link target under right-click coordinates:
      // 1. Markdown link [label](target)
      // 2. Bare https://... URL
      // 3. Bare file:// URI, Windows drive path, or UNC path
      let url: string | undefined;
      const clickPos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (clickPos !== null) {
        const line = view.state.doc.lineAt(clickPos);
        const offset = clickPos - line.from;

        const mdLinkRegex = /\[[^\]]*\]\(([^)\s]+(?:\([^)]*\))?[^)]*)\)/g;
        let match: RegExpExecArray | null;
        while ((match = mdLinkRegex.exec(line.text)) !== null) {
          if (offset >= match.index && offset <= match.index + match[0].length) {
            url = match[1].trim();
            break;
          }
        }

        if (!url) {
          const urlRegex = /https?:\/\/[^\s)>\]]+/g;
          while ((match = urlRegex.exec(line.text)) !== null) {
            if (offset >= match.index && offset <= match.index + match[0].length) {
              url = match[0];
              break;
            }
          }
        }

        if (!url) {
          const localMatches = findLocalPathsInText(line.text);
          const hit = localMatches.find((m) => offset >= m.from && offset <= m.to);
          if (hit) {
            url = hit.raw;
          }
        }
      }

      setRawMenu({
        x: e.clientX,
        y: e.clientY,
        url,
        hasSelection,
        selectedText,
      });
    };

    const getRawMenuItems = (): (ContextMenuItem | 'separator')[] => {
      if (!rawMenu) return [];
      const items: (ContextMenuItem | 'separator')[] = [];

      if (rawMenu.url) {
        const detectedUrl = rawMenu.url;
        const isWeb = isWebUrl(detectedUrl);
        const isLocalAbs = !isWeb && isAbsoluteLocalTarget(detectedUrl);
        items.push(
          {
            label: isLocalAbs ? 'Open in Default App' : 'Open Link',
            icon: <ExternalLink className="w-3.5 h-3.5 text-blue-400" />,
            onClick: () => {
              if (isWeb) {
                openURL(detectedUrl.startsWith('www.') ? `https://${detectedUrl}` : detectedUrl);
              } else if (isLocalAbs) {
                const rel = tryRelativizeLocalPathToWorkspace(detectedUrl, workspacePathRef.current);
                if (rel && onOpenFileRef.current) {
                  onOpenFileRef.current(rel);
                } else {
                  onOpenExternalRef.current?.(detectedUrl);
                }
              } else {
                const fromPath =
                  filePathRef.current && !filePathRef.current.startsWith('untitled-')
                    ? filePathRef.current
                    : 'untitled.md';
                const resolved = resolveRelativePath(fromPath, detectedUrl.split(/[?#]/)[0]);
                onOpenFileRef.current?.(resolved);
              }
            },
          },
          {
            label: isWeb ? 'Copy Link URL' : 'Copy Link Target',
            icon: <Copy className="w-3.5 h-3.5 text-emerald-400" />,
            onClick: () => {
              navigator.clipboard.writeText(detectedUrl).catch(() => {});
            },
          },
          'separator'
        );
      }

      items.push(
        {
          label: 'Cut',
          icon: <Scissors className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+X',
          disabled: !rawMenu.hasSelection,
          onClick: () => {
            const view = viewRef.current;
            if (!view || !rawMenu.hasSelection) return;
            const { from, to } = view.state.selection.main;
            navigator.clipboard.writeText(rawMenu.selectedText).catch(() => {});
            view.dispatch({ changes: { from, to, insert: '' } });
            view.focus();
          },
        },
        {
          label: 'Copy',
          icon: <Copy className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+C',
          disabled: !rawMenu.hasSelection,
          onClick: () => {
            if (!rawMenu.hasSelection) return;
            navigator.clipboard.writeText(rawMenu.selectedText).catch(() => {});
          },
        },
        {
          label: 'Paste',
          icon: <ClipboardPaste className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+V',
          onClick: () => {
            const view = viewRef.current;
            if (!view) return;
            navigator.clipboard
              .readText()
              .then((text) => {
                if (!text) return;
                const { from, to } = view.state.selection.main;
                view.dispatch({
                  changes: { from, to, insert: text },
                  selection: { anchor: from + text.length },
                });
                view.focus();
              })
              .catch(() => {});
          },
        },
        'separator',
        {
          label: 'Select All',
          icon: <TextSelect className="w-3.5 h-3.5" />,
          shortcut: 'Ctrl+A',
          onClick: () => {
            const view = viewRef.current;
            if (!view) return;
            view.dispatch({
              selection: { anchor: 0, head: view.state.doc.length },
            });
            view.focus();
          },
        }
      );

      if (onRevealInExplorer || onRevealInFileManager || onTogglePinNote || onBookmarkNote) {
        items.push('separator');
        if (onTogglePinNote) {
          items.push({
            label: isPinned ? 'Unpin Note' : 'Pin Note',
            icon: <Pin className="w-3.5 h-3.5 text-amber-400" />,
            shortcut: 'Shift+Alt+P',
            disabled: !canPinOrBookmark,
            onClick: () => onTogglePinNote(),
          });
        }
        if (onBookmarkNote) {
          items.push({
            label: isBookmarked ? 'Edit Bookmarks...' : 'Bookmark to Group...',
            icon: <Bookmark className="w-3.5 h-3.5 text-blue-400" />,
            shortcut: 'Shift+Alt+B',
            disabled: !canPinOrBookmark,
            onClick: () => onBookmarkNote(),
          });
        }
        if (onRevealInExplorer) {
          items.push({
            label: 'Reveal in Explorer',
            icon: <FolderSearch className="w-3.5 h-3.5 text-blue-400" />,
            shortcut: 'Shift+Alt+E',
            disabled: !canRevealInExplorer,
            onClick: () => onRevealInExplorer(),
          });
        }
        if (onRevealInFileManager) {
          items.push({
            label: 'Reveal in File Manager',
            icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" />,
            shortcut: 'Shift+Alt+R',
            disabled: !canRevealInFileManager,
            onClick: () => onRevealInFileManager(),
          });
        }
      }

      return items;
    };

    return (
      <div
        ref={containerRef}
        onContextMenu={handleRawContextMenu}
        className="w-full h-full overflow-hidden"
      >
        {rawMenu && (
          <ContextMenu
            x={rawMenu.x}
            y={rawMenu.y}
            items={getRawMenuItems()}
            onClose={() => setRawMenu(null)}
          />
        )}
      </div>
    );
  }
);

RawMarkdownEditor.displayName = 'RawMarkdownEditor';
