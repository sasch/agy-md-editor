import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
import {
  Bold,
  Italic,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code,
  Table as TableIcon,
  Link2,
  Save,
  Sparkles,
  Undo2,
  Redo2,
  Eye,
  FileCode2,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  Trash2,
  BookPlus,
  EyeOff,
  Check,
} from 'lucide-react';
import { FileNode } from '../../types/workspace';
import { resolveRelativePath } from '../../utils/path';
import { uploadImage } from '../../utils/api';
import { spellchecker, SpellcheckMode } from '../../utils/spellchecker';
import { HtmlComment } from './HtmlCommentExtension';
import { preprocessMarkdown, cleanMarkdownOutput } from '../../utils/markdownClean';
import { SpellcheckExtension, spellcheckPluginKey } from './SpellcheckExtension';
import { SmartTypographyExtension } from './SmartTypographyExtension';
import { RawMarkdownEditor, RawMarkdownEditorHandle } from './RawMarkdownEditor';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';
import { LinkNoteModal } from './LinkNoteModal';

interface WysiwygEditorProps {
  content: string;
  filePath: string;
  isDirty: boolean;
  onContentChange: (newContent: string) => void;
  onSave: (customContent?: string) => void;
  onOpenAgent: (selectedText?: string) => void;
  workspaceTree?: FileNode | null;
  onOpenFile?: (path: string) => void;
  autoSave?: boolean;
  spellcheckMode?: SpellcheckMode;
  smartTypography?: boolean;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
}

// Extend TaskList with `tight: true` so prosemirror-markdown serializes tight todo lists without blank lines
const TightTaskList = TaskList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tight: {
        default: true,
      },
    };
  },
});

// Separate YAML frontmatter (--- ... ---) from Markdown body
function parseFrontmatter(raw: string): { frontmatter: string | null; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (match) {
    return {
      frontmatter: match[1],
      body: raw.slice(match[0].length),
    };
  }
  return {
    frontmatter: null,
    body: raw,
  };
}

// Combine YAML frontmatter and Markdown body cleanly
function combineFrontmatter(frontmatter: string | null, body: string): string {
  if (!frontmatter || !frontmatter.trim()) {
    return body;
  }
  const cleanFm = frontmatter.trim();
  const cleanBody = body.trimStart();
  return `---\n${cleanFm}\n---\n\n${cleanBody}`;
}

export const WysiwygEditor: React.FC<WysiwygEditorProps> = ({
  content,
  filePath,
  isDirty,
  onContentChange,
  onSave,
  onOpenAgent,
  workspaceTree,
  onOpenFile,
  autoSave = true,
  spellcheckMode = 'both',
  smartTypography = true,
  showLineNumbers = true,
  wordWrap = true,
}) => {
  const [isRawMode, setIsRawMode] = useState(false);
  const [rawText, setRawText] = useState(content);
  const [spellMenu, setSpellMenu] = useState<{
    x: number;
    y: number;
    word: string;
    from: number;
    to: number;
    suggestions: string[];
  } | null>(null);

  const filePathRef = useRef(filePath);
  const onOpenFileRef = useRef(onOpenFile);
  const isAtTriggeredRef = useRef(false);
  const handleOpenLinkModalRef = useRef<() => void>(() => {});
  const rawEditorRef = useRef<RawMarkdownEditorHandle>(null);

  const isDirtyRef = useRef(isDirty);
  const autoSaveRef = useRef(autoSave);
  const spellcheckModeRef = useRef<SpellcheckMode>(spellcheckMode);
  const smartTypographyRef = useRef<boolean>(smartTypography);

  useEffect(() => {
    filePathRef.current = filePath;
    onOpenFileRef.current = onOpenFile;
    isDirtyRef.current = isDirty;
    autoSaveRef.current = autoSave;
    spellcheckModeRef.current = spellcheckMode;
    smartTypographyRef.current = smartTypography;
  }, [filePath, onOpenFile, isDirty, autoSave, spellcheckMode, smartTypography]);

  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkSelectedText, setLinkSelectedText] = useState('');

  // Extract initial frontmatter and body
  const initialParsed = useMemo(() => parseFrontmatter(content), []);
  const [frontmatter, setFrontmatter] = useState<string | null>(initialParsed.frontmatter);
  const [showProperties, setShowProperties] = useState(true);

  const handlePasteImageRef = useRef<(file: File) => Promise<void>>(() => Promise.resolve());

  const getCurrentDoc = useCallback(() => {
    if (isRawMode) {
      return rawText;
    }
    const bodyMd = editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    return combineFrontmatter(frontmatter, bodyMd);
  }, [isRawMode, rawText, frontmatter]);

  const triggerSave = useCallback(() => {
    const doc = getCurrentDoc();
    onSave(doc);
  }, [getCurrentDoc, onSave]);

  const triggerSaveRef = useRef(triggerSave);
  useEffect(() => {
    triggerSaveRef.current = triggerSave;
  }, [triggerSave]);

  // Auto-save on window blur, beforeunload, or unmount
  useEffect(() => {
    const handleBlur = () => {
      if (autoSaveRef.current && isDirtyRef.current) {
        triggerSaveRef.current();
      }
    };
    window.addEventListener('blur', handleBlur);
    window.addEventListener('beforeunload', handleBlur);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('beforeunload', handleBlur);
      if (autoSaveRef.current && isDirtyRef.current) {
        triggerSaveRef.current();
      }
    };
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
        codeBlock: {
          HTMLAttributes: {
            class: 'rounded-lg bg-zinc-900 p-4 font-mono text-xs my-3 text-zinc-200 border border-zinc-800',
          },
        },
      }),
      Markdown.configure({
        html: true,
        transformPastedText: true,
        transformCopiedText: true,
      }),
      HtmlComment,
      SpellcheckExtension.configure({
        getMode: () => spellcheckModeRef.current,
      }),
      SmartTypographyExtension.configure({
        getEnabled: () => smartTypographyRef.current,
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: 'border-collapse table-auto w-full my-4 border border-zinc-700',
        },
      }),
      TableRow,
      TableHeader.configure({
        HTMLAttributes: {
          class: 'border border-zinc-700 bg-zinc-800/80 px-3 py-2 text-left font-semibold text-xs text-zinc-200',
        },
      }),
      TableCell.configure({
        HTMLAttributes: {
          class: 'border border-zinc-700 px-3 py-2 text-xs text-zinc-300',
        },
      }),
      TightTaskList.configure({
        HTMLAttributes: {
          class: 'space-y-1 my-2 list-none p-0',
        },
      }),
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          class: 'flex items-start gap-2 text-sm',
        },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-blue-400 underline cursor-pointer hover:text-blue-300',
        },
      }),
      Placeholder.configure({
        placeholder: 'Start writing clean Markdown here... Type @ to link notes',
      }),
      Image.configure({
        inline: true,
        allowBase64: true,
        HTMLAttributes: {
          class: 'rounded-lg max-w-full my-4 border border-zinc-800 shadow-md',
        },
      }),
    ],
    content: preprocessMarkdown(initialParsed.body),
    editorProps: {
      attributes: {
        spellcheck: 'false',
        class:
          'focus:outline-none min-h-[500px] text-zinc-200 max-w-4xl mx-auto py-4 px-6 text-sm leading-relaxed prose prose-invert prose-headings:text-zinc-100 prose-p:my-2 prose-ul:my-2 prose-ol:my-2',
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith('image/')) {
            const file = items[i].getAsFile();
            if (file) {
              event.preventDefault();
              handlePasteImageRef.current(file);
              return true;
            }
          }
        }
        return false;
      },
      handleKeyDown: (view, event) => {
        if (event.key === '@') {
          const { from, empty } = view.state.selection;
          let shouldTrigger = false;
          if (empty) {
            if (from <= 1) {
              shouldTrigger = true;
            } else {
              const charBefore = view.state.doc.textBetween(Math.max(1, from - 1), from);
              if (!charBefore || /\s/.test(charBefore) || charBefore === '\n') {
                shouldTrigger = true;
              }
            }
          } else {
            shouldTrigger = true;
          }

          if (shouldTrigger) {
            event.preventDefault();
            isAtTriggeredRef.current = true;
            handleOpenLinkModalRef.current();
            return true;
          }
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a');
        if (anchor) {
          const href = anchor.getAttribute('href');
          if (href) {
            event.preventDefault();
            if (href.startsWith('http://') || href.startsWith('https://')) {
              window.open(href, '_blank', 'noopener,noreferrer');
            } else if (onOpenFileRef.current) {
              const resolved = resolveRelativePath(filePathRef.current, href);
              onOpenFileRef.current(resolved);
            }
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      const bodyMd = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
      const fullDoc = combineFrontmatter(frontmatter, bodyMd);
      setRawText(fullDoc);
      onContentChange(fullDoc);
    },
    onBlur: () => {
      if (autoSaveRef.current && isDirtyRef.current) {
        triggerSaveRef.current();
      }
    },
  });

  const editorRef = useRef(editor);
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const handlePasteImage = useCallback(async (file: File) => {
    try {
      const uploadedPath = await uploadImage(file);
      if (editorRef.current) {
        editorRef.current
          .chain()
          .focus()
          .setImage({ src: uploadedPath, alt: file.name || 'image' })
          .run();
      }
    } catch (err) {
      console.error('Failed to paste image in WYSIWYG mode', err);
    }
  }, []);

  useEffect(() => {
    handlePasteImageRef.current = handlePasteImage;
  }, [handlePasteImage]);

  // Load EN+DE dictionaries and refresh spellcheck decorations on mode/dictionary changes
  const refreshSpellcheck = useCallback(() => {
    if (editorRef.current && !editorRef.current.isDestroyed) {
      const view = editorRef.current.view;
      view.dispatch(view.state.tr.setMeta(spellcheckPluginKey, { refresh: true }));
    }
  }, []);

  useEffect(() => {
    if (spellcheckMode !== 'off') {
      spellchecker.ensureLoaded();
    }
    const unsub = spellchecker.subscribe(refreshSpellcheck);
    refreshSpellcheck();
    return unsub;
  }, [spellcheckMode, refreshSpellcheck]);

  const handleEditorContextMenu = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const spellEl = target?.closest('.spell-error') as HTMLElement | null;
      if (!spellEl) return;

      const word = spellEl.getAttribute('data-spell-word');
      const from = Number(spellEl.getAttribute('data-spell-from'));
      const to = Number(spellEl.getAttribute('data-spell-to'));
      if (!word || Number.isNaN(from) || Number.isNaN(to)) return;

      e.preventDefault();
      e.stopPropagation();

      const suggestions = spellchecker.getSuggestions(word, spellcheckModeRef.current);
      setSpellMenu({
        x: e.clientX,
        y: e.clientY,
        word,
        from,
        to,
        suggestions,
      });
    },
    []
  );

  const getSpellMenuItems = (): (ContextMenuItem | 'separator')[] => {
    if (!spellMenu) return [];
    const items: (ContextMenuItem | 'separator')[] = [];

    if (spellMenu.suggestions.length > 0) {
      for (const suggestion of spellMenu.suggestions) {
        items.push({
          label: suggestion,
          icon: <Check className="w-3.5 h-3.5 text-emerald-400" />,
          onClick: () => {
            if (editorRef.current && !editorRef.current.isDestroyed) {
              editorRef.current
                .chain()
                .focus()
                .insertContentAt({ from: spellMenu.from, to: spellMenu.to }, suggestion)
                .run();
            }
          },
        });
      }
    } else {
      items.push({
        label: 'No suggestions found',
        disabled: true,
        onClick: () => {},
      });
    }

    items.push(
      'separator',
      {
        label: `Add "${spellMenu.word}" to Dictionary`,
        icon: <BookPlus className="w-3.5 h-3.5 text-blue-400" />,
        onClick: () => spellchecker.addPersonalWord(spellMenu.word),
      },
      {
        label: `Ignore "${spellMenu.word}"`,
        icon: <EyeOff className="w-3.5 h-3.5 text-zinc-400" />,
        onClick: () => spellchecker.ignoreWord(spellMenu.word),
      }
    );

    return items;
  };

  const handleAddFrontmatter = useCallback(() => {
    const defaultFm = 'tags:\n  - \n';
    setFrontmatter(defaultFm);
    setShowProperties(true);
    const bodyMd = isRawMode ? rawText : editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    const fullDoc = combineFrontmatter(defaultFm, bodyMd);
    if (isRawMode) setRawText(fullDoc);
    onContentChange(fullDoc);
  }, [isRawMode, rawText, editor, onContentChange]);

  const handleRemoveFrontmatter = useCallback(() => {
    setFrontmatter(null);
    const bodyMd = isRawMode ? rawText : editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    if (isRawMode) setRawText(bodyMd);
    onContentChange(bodyMd);
  }, [isRawMode, rawText, editor, onContentChange]);

  const handleOpenLinkModal = useCallback(() => {
    let selected = '';
    if (editor && !editor.state.selection.empty) {
      const { from, to } = editor.state.selection;
      selected = editor.state.doc.textBetween(from, to, ' ');
    }
    setLinkSelectedText(selected);
    setIsLinkModalOpen(true);
  }, [editor]);

  handleOpenLinkModalRef.current = handleOpenLinkModal;

  const handleInsertLink = useCallback(
    (label: string, href: string) => {
      isAtTriggeredRef.current = false;
      if (isRawMode && rawEditorRef.current) {
        rawEditorRef.current.insertText(`[${label}](${href})`);
        return;
      }

      if (!editor) return;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: label,
          marks: [
            {
              type: 'link',
              attrs: { href },
            },
          ],
        })
        .run();
    },
    [editor, isRawMode]
  );

  const handleCloseLinkModal = useCallback(() => {
    setIsLinkModalOpen(false);
    if (isAtTriggeredRef.current) {
      isAtTriggeredRef.current = false;
      if (isRawMode && rawEditorRef.current) {
        rawEditorRef.current.insertText('@');
      } else if (editor) {
        editor.chain().focus().insertContent('@').run();
      }
    }
  }, [editor, isRawMode]);

  // Synchronize file changes or file switching
  useEffect(() => {
    const { frontmatter: newFm, body: newBody } = parseFrontmatter(content);
    setFrontmatter(newFm);
    setRawText(content);

    if (editor && !editor.isDestroyed) {
      const currentBody = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
      if (newBody !== currentBody && !isDirty) {
        editor.commands.setContent(preprocessMarkdown(newBody), { emitUpdate: false });
      }
    }
  }, [content, filePath, editor, isDirty]);

  // Handle Ctrl+S and Ctrl+K keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        triggerSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleOpenLinkModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerSave, handleOpenLinkModal]);

  const handleRawValueChange = useCallback(
    (newText: string) => {
      setRawText(newText);
      const { frontmatter: newFm } = parseFrontmatter(newText);
      setFrontmatter(newFm);
      onContentChange(newText);
    },
    [onContentChange]
  );

  const handleFrontmatterEdit = (newFm: string) => {
    setFrontmatter(newFm);
    const bodyMd = editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    const fullDoc = combineFrontmatter(newFm, bodyMd);
    setRawText(fullDoc);
    onContentChange(fullDoc);
  };

  const toggleRawMode = useCallback(() => {
    if (isRawMode) {
      // Switching back to WYSIWYG
      const { frontmatter: parsedFm, body: parsedBody } = parseFrontmatter(rawText);
      setFrontmatter(parsedFm);
      if (editor) {
        editor.commands.setContent(preprocessMarkdown(parsedBody), { emitUpdate: false });
      }
      setIsRawMode(false);
    } else {
      // Switching to Raw Markdown
      const bodyMd = editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
      const fullDoc = combineFrontmatter(frontmatter, bodyMd);
      setRawText(fullDoc);
      setIsRawMode(true);
    }
  }, [isRawMode, editor, rawText, frontmatter]);

  if (!editor && !isRawMode) return null;

  return (
    <div className="flex flex-col h-full bg-workspace-bg">
      {/* Top Header & Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-3 py-1.5 border-b border-workspace-border bg-workspace-surface/50 text-xs text-workspace-muted gap-2 select-none">
        {/* Left: File info */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-zinc-300 font-medium">{filePath}</span>
          {isDirty && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-400 font-medium">
              Unsaved
            </span>
          )}
        </div>

        {/* Center: Formatting Toolbar (WYSIWYG Mode only) */}
        {!isRawMode && editor && (
          <div className="flex items-center gap-0.5 bg-workspace-bg/80 border border-workspace-border rounded-lg p-0.5">
            <button
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold (Ctrl+B)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('bold') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic (Ctrl+I)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('italic') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleStrike().run()}
              title="Strikethrough"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('strike') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>

            <div className="w-[1px] h-3.5 bg-workspace-border mx-1" />

            <button
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              title="Heading 1 (#)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('heading', { level: 1 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              title="Heading 2 (##)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('heading', { level: 2 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              title="Heading 3 (###)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('heading', { level: 3 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Heading3 className="w-3.5 h-3.5" />
            </button>

            <div className="w-[1px] h-3.5 bg-workspace-border mx-1" />

            <button
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bullet List (-)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('bulletList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered List (1.)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('orderedList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleTaskList().run()}
              title="Checklist (- [ ])"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('taskList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>

            <div className="w-[1px] h-3.5 bg-workspace-border mx-1" />

            <button
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Quote (>)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('blockquote') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              title="Code Block (```)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('codeBlock') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              title="Insert Table"
              className="p-1 rounded hover:bg-workspace-surface hover:text-white text-zinc-400 transition-colors"
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleOpenLinkModal}
              title="Insert Note Link (@ or Ctrl+K)"
              className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                editor.isActive('link') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-[1px] h-3.5 bg-workspace-border mx-1" />

            <button
              onClick={() => editor.chain().focus().undo().run()}
              title="Undo (Ctrl+Z)"
              className="p-1 rounded hover:bg-workspace-surface text-zinc-400 hover:text-white transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => editor.chain().focus().redo().run()}
              title="Redo (Ctrl+Y)"
              className="p-1 rounded hover:bg-workspace-surface text-zinc-400 hover:text-white transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Right: Actions & Mode Toggle */}
        <div className="flex items-center gap-2">
          {/* Ask AI Trigger */}
          <button
            onClick={() => {
              let selection = '';
              if (!isRawMode && editor) {
                const { from, to } = editor.state.selection;
                selection = editor.state.doc.textBetween(from, to, ' ');
              }
              onOpenAgent(selection);
            }}
            title="Ask Claude / Antigravity"
            className="flex items-center gap-1 px-2 py-1 rounded bg-purple-600/20 text-purple-300 hover:bg-purple-600/30 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>

          {/* Add Properties if none exist */}
          {frontmatter === null && (
            <button
              onClick={handleAddFrontmatter}
              title="Add YAML Properties / Frontmatter"
              className="flex items-center gap-1 px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 hover:text-blue-400 border border-zinc-700/60 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-blue-400" />
              <span className="hidden sm:inline text-[11px] font-medium">+ Properties</span>
            </button>
          )}

          {/* Save Button */}
          <button
            onClick={() => triggerSave()}
            title={autoSave ? 'Auto-Save is active (Ctrl+S to save immediately)' : 'Save file (Ctrl+S)'}
            className={`flex items-center gap-1 px-2.5 py-1 rounded transition-colors ${
              isDirty
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'hover:bg-workspace-border text-zinc-400'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isDirty ? 'Save' : 'Saved'}</span>
          </button>

          {/* Toggle WYSIWYG vs Raw Source Markdown */}
          <button
            onClick={toggleRawMode}
            title={isRawMode ? 'Switch to WYSIWYG Mode' : 'Switch to Raw Markdown Source'}
            className={`flex items-center gap-1 px-2 py-1 rounded border border-workspace-border transition-colors ${
              isRawMode
                ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                : 'bg-workspace-surface hover:bg-workspace-border text-zinc-300'
            }`}
          >
            {isRawMode ? <Eye className="w-3.5 h-3.5" /> : <FileCode2 className="w-3.5 h-3.5" />}
            <span className="hidden md:inline font-mono text-[11px]">
              {isRawMode ? 'WYSIWYG' : 'Raw Markdown'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto">
        {isRawMode ? (
          <div className="h-full p-4">
            <RawMarkdownEditor
              ref={rawEditorRef}
              value={rawText}
              onChange={handleRawValueChange}
              onSave={triggerSave}
              onBlur={() => {
                if (autoSaveRef.current && isDirtyRef.current) {
                  triggerSaveRef.current();
                }
              }}
              onTriggerLinkModal={() => {
                isAtTriggeredRef.current = true;
                setLinkSelectedText('');
                setIsLinkModalOpen(true);
              }}
              showLineNumbers={showLineNumbers}
              wordWrap={wordWrap}
            />
          </div>
        ) : (
          <div className="min-h-full py-4">
            {/* Obsidian-Style YAML Properties / Frontmatter Card (only when frontmatter exists) */}
            {frontmatter !== null && (
              <div className="max-w-4xl mx-auto px-6 mb-4">
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-lg p-3 text-xs">
                  <div className="flex items-center justify-between text-zinc-400 select-none">
                    <div
                      onClick={() => setShowProperties(!showProperties)}
                      className="flex items-center gap-1.5 font-medium cursor-pointer hover:text-zinc-200"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
                      <span>Properties (YAML Frontmatter)</span>
                      {showProperties ? (
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                      )}
                    </div>
                    <button
                      onClick={handleRemoveFrontmatter}
                      title="Remove YAML Frontmatter"
                      className="p-1 hover:bg-zinc-800 text-zinc-500 hover:text-red-400 rounded transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {showProperties && (
                    <div className="mt-2.5 pt-2 border-t border-zinc-800">
                      <textarea
                        value={frontmatter || ''}
                        onChange={(e) => handleFrontmatterEdit(e.target.value)}
                        placeholder="tags:\n  - diary\nparent: [[Tagebuch]]"
                        rows={Math.max(3, (frontmatter || '').split('\n').length)}
                        className="w-full bg-zinc-950/80 font-mono text-[11px] text-zinc-300 border border-zinc-800/80 rounded p-2.5 focus:outline-none focus:border-blue-500 leading-relaxed resize-y placeholder:text-zinc-600"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* WYSIWYG Editor Body */}
            <div onContextMenu={handleEditorContextMenu}>
              <EditorContent editor={editor} />
            </div>
          </div>
        )}
      </div>

      {spellMenu && (
        <ContextMenu
          x={spellMenu.x}
          y={spellMenu.y}
          items={getSpellMenuItems()}
          onClose={() => setSpellMenu(null)}
        />
      )}

      <LinkNoteModal
        isOpen={isLinkModalOpen}
        onClose={handleCloseLinkModal}
        root={workspaceTree || null}
        currentFilePath={filePath}
        selectedText={linkSelectedText}
        onInsertLink={handleInsertLink}
      />
    </div>
  );
};
