import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { EditorState } from '@codemirror/state';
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
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { uploadImage } from '../../utils/api';

export interface RawMarkdownEditorHandle {
  insertText: (text: string) => void;
  focus: () => void;
}

interface RawMarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSave: () => void;
  onBlur?: () => void;
  onTriggerLinkModal?: () => void;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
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
  ({ value, onChange, onSave, onBlur, onTriggerLinkModal, showLineNumbers = true, wordWrap = true }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onBlurRef = useRef(onBlur);
    const onTriggerLinkModalRef = useRef(onTriggerLinkModal);

    useEffect(() => {
      onChangeRef.current = onChange;
      onSaveRef.current = onSave;
      onBlurRef.current = onBlur;
      onTriggerLinkModalRef.current = onTriggerLinkModal;
    }, [onChange, onSave, onBlur, onTriggerLinkModal]);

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
      focus: () => {
        viewRef.current?.focus();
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
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current();
              return true;
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          blur: () => {
            onBlurRef.current?.();
          },
          keydown: (event, view) => {
            if (event.key === '@' && onTriggerLinkModalRef.current) {
              const pos = view.state.selection.main.from;
              const charBefore = pos > 0 ? view.state.doc.sliceString(pos - 1, pos) : '';
              if (pos === 0 || /\s/.test(charBefore)) {
                event.preventDefault();
                onTriggerLinkModalRef.current();
                return true;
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

    // Sync external value updates when not originating from CodeMirror itself
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (value !== current) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
      }
    }, [value]);

    return <div ref={containerRef} className="w-full h-full overflow-hidden" />;
  }
);

RawMarkdownEditor.displayName = 'RawMarkdownEditor';
