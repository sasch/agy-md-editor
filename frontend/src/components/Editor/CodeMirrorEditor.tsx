import React, { useEffect, useRef, useState, useCallback } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { uploadImage } from '../../utils/api';
import { Columns, Eye, Code, Save, Sparkles } from 'lucide-react';
import katex from 'katex';
import mermaid from 'mermaid';

interface CodeMirrorEditorProps {
  content: string;
  filePath: string;
  isDirty: boolean;
  onContentChange: (newContent: string) => void;
  onSave: () => void;
  onOpenAgent: (selectedText?: string) => void;
}

// Simple markdown preview parser for KaTeX, Task lists, and Mermaid
function renderMarkdownPreview(raw: string): string {
  // Convert KaTeX display $$...$$
  let html = raw.replace(/\$\$([\s\S]*?)\$\$/g, (_, math) => {
    try {
      return `<div class="my-3 py-2 text-center">${katex.renderToString(math, { displayMode: true, throwOnError: false })}</div>`;
    } catch {
      return math;
    }
  });

  // Convert KaTeX inline $...$
  html = html.replace(/\$([^\$\n]+)\$/g, (_, math) => {
    try {
      return katex.renderToString(math, { displayMode: false, throwOnError: false });
    } catch {
      return math;
    }
  });

  // Convert Task lists
  html = html.replace(/^- \[x\] (.*)$/gim, '<div class="flex items-center gap-2 my-1"><input type="checkbox" checked disabled class="accent-blue-500 rounded" /><span class="line-through text-zinc-400">$1</span></div>');
  html = html.replace(/^- \[ \] (.*)$/gim, '<div class="flex items-center gap-2 my-1"><input type="checkbox" disabled class="accent-blue-500 rounded" /><span>$1</span></div>');

  // Convert [[wiki-links]]
  html = html.replace(/\[\[(.*?)\]\]/g, '<span class="text-blue-400 font-medium cursor-pointer hover:underline">[[ $1 ]]</span>');

  return html;
}

export const CodeMirrorEditor: React.FC<CodeMirrorEditorProps> = ({
  content,
  filePath,
  isDirty,
  onContentChange,
  onSave,
  onOpenAgent,
}) => {
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [viewMode, setViewMode] = useState<'editor' | 'split' | 'preview'>('split');
  const [renderedContent, setRenderedContent] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);

  // Initialize Mermaid
  useEffect(() => {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'dark',
      securityLevel: 'loose',
    });
  }, []);

  // Handle paste image
  const handlePaste = useCallback(
    async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            try {
              const uploadedPath = await uploadImage(file);
              const imgMarkdown = `\n![${file.name || 'image'}](${uploadedPath})\n`;
              if (viewRef.current) {
                const pos = viewRef.current.state.selection.main.head;
                viewRef.current.dispatch({
                  changes: { from: pos, insert: imgMarkdown },
                });
              }
            } catch (err) {
              console.error('Image upload failed', err);
            }
          }
        }
      }
    },
    []
  );

  // Initialize CodeMirror 6
  useEffect(() => {
    if (!editorContainerRef.current) return;

    const customKeymap = keymap.of([
      {
        key: 'Mod-s',
        run: () => {
          onSave();
          return true;
        },
      },
      ...defaultKeymap,
      ...historyKeymap,
    ]);

    const state = EditorState.create({
      doc: content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        markdown(),
        oneDark,
        customKeymap,
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const newContent = update.state.doc.toString();
            onContentChange(newContent);
          }
        }),
        EditorView.domEventHandlers({
          paste: (e) => {
            handlePaste(e);
          },
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: editorContainerRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
    };
  }, [filePath]); // Re-create on file switch

  // Update doc if external changes arrive and buffer is not dirty
  useEffect(() => {
    if (viewRef.current) {
      const currentDoc = viewRef.current.state.doc.toString();
      if (content !== currentDoc && !isDirty) {
        viewRef.current.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: content },
        });
      }
    }
    setRenderedContent(renderMarkdownPreview(content));
  }, [content, isDirty]);

  // Render Mermaid diagrams in preview
  useEffect(() => {
    if (previewRef.current && (viewMode === 'split' || viewMode === 'preview')) {
      const codeBlocks = previewRef.current.querySelectorAll('pre.mermaid, code.language-mermaid');
      codeBlocks.forEach(async (el, idx) => {
        try {
          const id = `mermaid-svg-${idx}-${Date.now()}`;
          const { svg } = await mermaid.render(id, el.textContent || '');
          const container = document.createElement('div');
          container.className = 'my-4 flex justify-center';
          container.innerHTML = svg;
          el.parentNode?.replaceChild(container, el);
        } catch {
          // ignore mermaid render error
        }
      });
    }
  }, [renderedContent, viewMode]);

  return (
    <div className="flex flex-col h-full bg-workspace-bg">
      {/* Editor Sub-Header Toolbar */}
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-workspace-border bg-workspace-surface/50 text-xs text-workspace-muted select-none">
        <div className="flex items-center gap-2">
          <span className="font-mono text-zinc-400">{filePath}</span>
          {isDirty && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-400 font-medium">
              Unsaved
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Quick AI Trigger */}
          <button
            onClick={() => {
              const selection = viewRef.current
                ? viewRef.current.state.sliceDoc(
                    viewRef.current.state.selection.main.from,
                    viewRef.current.state.selection.main.to
                  )
                : '';
              onOpenAgent(selection);
            }}
            title="Ask Claude / Antigravity"
            className="flex items-center gap-1 px-2 py-1 rounded bg-purple-600/20 text-purple-300 hover:bg-purple-600/30 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>

          {/* Save Button */}
          <button
            onClick={onSave}
            title="Save file (Ctrl+S)"
            className={`flex items-center gap-1 px-2 py-1 rounded transition-colors ${
              isDirty
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'hover:bg-workspace-border text-zinc-400'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Save</span>
          </button>

          {/* View Modes */}
          <div className="flex items-center rounded border border-workspace-border overflow-hidden ml-2">
            <button
              onClick={() => setViewMode('editor')}
              title="Editor Only"
              className={`p-1 ${viewMode === 'editor' ? 'bg-workspace-border text-white' : 'hover:bg-workspace-surface'}`}
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('split')}
              title="Split View"
              className={`p-1 ${viewMode === 'split' ? 'bg-workspace-border text-white' : 'hover:bg-workspace-surface'}`}
            >
              <Columns className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('preview')}
              title="Preview Only"
              className={`p-1 ${viewMode === 'preview' ? 'bg-workspace-border text-white' : 'hover:bg-workspace-surface'}`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* CodeMirror 6 Editor */}
        <div
          ref={editorContainerRef}
          className={`h-full overflow-auto font-mono text-sm ${
            viewMode === 'preview'
              ? 'hidden'
              : viewMode === 'split'
              ? 'w-1/2 border-r border-workspace-border'
              : 'w-full'
          }`}
        />

        {/* Live Preview */}
        {(viewMode === 'split' || viewMode === 'preview') && (
          <div
            ref={previewRef}
            className={`h-full overflow-y-auto p-6 prose prose-invert max-w-none text-workspace-text ${
              viewMode === 'preview' ? 'w-full' : 'w-1/2'
            }`}
          >
            <div
              dangerouslySetInnerHTML={{ __html: renderedContent }}
              className="space-y-4"
            />
          </div>
        )}
      </div>
    </div>
  );
};
