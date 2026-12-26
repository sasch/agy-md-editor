import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { Editor, wrappingInputRule } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import OrderedList from '@tiptap/extension-ordered-list';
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
  Search,
  MoreHorizontal,
  Type,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Scissors,
  ClipboardPaste,
  ExternalLink,
  Unlink,
  TextSelect,
  FileText,
  User,
  FolderSearch,
  FolderOpen,
  Pin,
  Bookmark,
} from 'lucide-react';
import { FileNode, TabViewState } from '../../types/workspace';
import { Person, PersonClickBehavior } from '../../types/people';
import { computeRelativeLink, resolveRelativePath } from '../../utils/path';
import {
  buildPersonLinkMarkdown,
  getDeterministicColor,
  getPersonInitials,
  isPersonPath,
} from '../../utils/peopleUtils';
import { uploadImage, openURL } from '../../utils/api';
import { spellchecker, SpellcheckMode } from '../../utils/spellchecker';
import { HtmlComment } from './HtmlCommentExtension';
import { BlankLineParagraph } from './BlankLineParagraphExtension';
import {
  PersonMentionExtension,
  PERSON_MENTION_REFRESH_META,
} from './PersonMentionExtension';
import {
  MentionPopover,
  MentionCoords,
  MentionItem,
  buildMentionItems,
  collectWorkspaceNotes,
  collectWorkspaceFiles,
} from './MentionPopover';
import { LocalPathLinkExtension } from './LocalPathLinkExtension';
import {
  isWebUrl,
  isAbsoluteLocalTarget,
  stripSurroundingQuotes,
  buildLocalLinkInsertion,
  fileUriToDisplayPath,
  tryRelativizeLocalPathToWorkspace,
  isAllowedTipTapLinkUri,
} from '../../utils/localLinks';
import { MermaidCodeBlock } from './MermaidCodeBlockExtension';
import { DiagramEmbed } from './DiagramEmbedExtension';
import {
  preprocessMarkdown,
  cleanMarkdownOutput,
  isDateText,
  detectFileFormat,
  applyFileFormat,
  FileFormatInfo,
} from '../../utils/markdownClean';
import { SpellcheckExtension, spellcheckPluginKey } from './SpellcheckExtension';
import { SmartTypographyExtension } from './SmartTypographyExtension';
import {
  SearchHighlightExtension,
  searchPluginKey,
  scrollActiveSearchMatchIntoView,
} from './SearchHighlightExtension';
import {
  HeadingFoldExtension,
  foldAllHeadings,
  unfoldAllHeadings,
  unfoldHeadingContainingPos,
} from './HeadingFoldExtension';
import { FindReplaceBar } from './FindReplaceBar';
import { SearchOverviewRuler } from './SearchOverviewRuler';
import {
  RawMarkdownEditor,
  RawMarkdownEditorHandle,
  RawMentionState,
} from './RawMarkdownEditor';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';
import { ResizeHandle } from '../Common/ResizeHandle';
import { LinkNoteModal } from './LinkNoteModal';
import {
  OutlineSidebar,
  OutlineHeading,
  extractMarkdownHeadings,
} from '../Sidebar/OutlineSidebar';

interface WysiwygEditorProps {
  content: string;
  filePath: string;
  isDirty: boolean;
  onContentChange: (newContent: string) => void;
  onSave: (customContent?: string) => void;
  workspaceTree?: FileNode | null;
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
  autoSave?: boolean;
  autoSaveMode?: 'blur' | 'debounce';
  cursorLine?: number;
  cursorLineNonce?: number;
  spellcheckMode?: SpellcheckMode;
  smartTypography?: boolean;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  fontSize?: number;
  showOutline?: boolean;
  onCloseOutline?: () => void;
  outlineWidth?: number;
  onResizeOutline?: (deltaX: number) => void;
  onResetOutlineWidth?: () => void;
  initialViewState?: TabViewState;
  onSaveViewState?: (state: TabViewState) => void;
  onRawModeChange?: (isRawMode: boolean) => void;
  people?: Person[];
  peopleFolder?: string;
  personClickBehavior?: PersonClickBehavior;
  onInspectPerson?: (personPath: string) => void;
  onQuickCreatePerson?: (name: string) => Promise<Person | null>;
  onRequestCreatePersonModal?: (
    initialName: string,
    onCreated: (person: Person) => void
  ) => void;
}

// Extend TaskList so tight task lists stay tight while intentional blank lines
// between task items (loose lists) are detected on load and preserved on save.
const PreservingTaskList = TaskList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tight: {
        default: true,
        parseHTML: (element) =>
          element.getAttribute('data-tight') === 'true' || !element.querySelector(':scope > li > p'),
        renderHTML: (attributes) => ({
          'data-tight': attributes.tight ? 'true' : 'false',
        }),
      },
    };
  },
});

// Custom OrderedList that only auto-triggers on `1. ` (never leading-zero dates like `01. ` or `15. `)
// and never wraps headings (e.g. `# 1. Dez 2026` or `# 01. Dez 2026`).
const SafeOrderedList = OrderedList.extend({
  addInputRules() {
    const baseRule = wrappingInputRule({
      find: /^(1)\.\s$/,
      type: this.type,
      getAttributes: () => ({ start: 1 }),
      joinPredicate: (match, node) =>
        node.childCount + node.attrs.start === Number(match[1]),
    });
    const origHandler = baseRule.handler;
    baseRule.handler = (props) => {
      if (props.state.selection.$from.parent.type.name === 'heading') {
        return null;
      }
      return origHandler(props);
    };
    return [baseRule];
  },
});

// Separate YAML frontmatter (--- ... ---) from Markdown body, consuming only the standard
// separator (up to 1 blank line) so any extra blank lines after frontmatter stay editable in the body.
function parseFrontmatter(raw: string): {
  frontmatter: string | null;
  body: string;
  rawPrefix: string | null;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n(?:\r?\n)?)?/);
  if (match) {
    return {
      frontmatter: match[1],
      body: raw.slice(match[0].length),
      rawPrefix: match[0],
    };
  }
  return {
    frontmatter: null,
    body: raw,
    rawPrefix: null,
  };
}

// Combine YAML frontmatter and Markdown body cleanly, keeping the original prefix verbatim if untouched
// and preserving any leading blank lines in the body when frontmatter is edited.
function combineFrontmatter(
  frontmatter: string | null,
  body: string,
  rawPrefix?: string | null,
  frontmatterDirty?: boolean
): string {
  if (!frontmatter || !frontmatter.trim()) {
    return body;
  }
  if (rawPrefix && !frontmatterDirty) {
    return `${rawPrefix.replace(/\r\n/g, '\n')}${body}`;
  }
  const cleanFm = frontmatter.trim();
  return body.length > 0 ? `---\n${cleanFm}\n---\n\n${body}` : `---\n${cleanFm}\n---\n`;
}

export const WysiwygEditor: React.FC<WysiwygEditorProps> = ({
  content,
  filePath,
  isDirty,
  onContentChange,
  onSave,
  workspaceTree,
  workspacePath = '',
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
  autoSave = true,
  autoSaveMode = 'blur',
  cursorLine,
  cursorLineNonce,
  spellcheckMode = 'both',
  smartTypography = true,
  showLineNumbers = true,
  wordWrap = true,
  fontSize,
  showOutline = false,
  onCloseOutline,
  outlineWidth = 256,
  onResizeOutline,
  onResetOutlineWidth,
  initialViewState,
  onSaveViewState,
  onRawModeChange,
  people = [],
  peopleFolder = 'People',
  personClickBehavior = 'sidebar',
  onInspectPerson,
  onQuickCreatePerson,
  onRequestCreatePersonModal,
}) => {
  const [isRawMode, setIsRawMode] = useState(initialViewState?.isRawMode ?? false);
  const [rawText, setRawText] = useState(content);
  const [isFindOpen, setIsFindOpen] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matchCount, setMatchCount] = useState(0);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [matchRatios, setMatchRatios] = useState<number[]>([]);
  const [findFocusTrigger, setFindFocusTrigger] = useState(0);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const [toolbarWidth, setToolbarWidth] = useState<number>(1000);
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [foldSummary, setFoldSummary] = useState<{ total: number; folded: number }>({
    total: 0,
    folded: 0,
  });
  const [rawFoldedAll, setRawFoldedAll] = useState(false);

  const foldStorageKey = `agy_folded_headings_${filePath}`;
  const foldStorageKeyRef = useRef(foldStorageKey);
  foldStorageKeyRef.current = foldStorageKey;
  const [editorMenu, setEditorMenu] = useState<{
    x: number;
    y: number;
    spell?: {
      word: string;
      from: number;
      to: number;
      suggestions: string[];
    };
    link?: {
      href: string;
      text: string;
      isExternal: boolean;
      isLocalPath?: boolean;
      isBareLocal?: boolean;
      pos: number | null;
    };
    hasSelection: boolean;
    selectedText: string;
  } | null>(null);

  const [linkTooltip, setLinkTooltip] = useState<{
    url: string;
    isExternal: boolean;
    person?: Person;
    x: number;
    y: number;
    placeAbove: boolean;
  } | null>(null);
  const hoveredAnchorRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [wysiwygHeadings, setWysiwygHeadings] = useState<OutlineHeading[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [rawActiveLine, setRawActiveLine] = useState<number>(1);
  const onSaveViewStateRef = useRef(onSaveViewState);
  onSaveViewStateRef.current = onSaveViewState;
  const onRawModeChangeRef = useRef(onRawModeChange);
  onRawModeChangeRef.current = onRawModeChange;
  const viewStateRef = useRef<TabViewState>({
    scrollTop: initialViewState?.scrollTop ?? 0,
    cursorPos: initialViewState?.cursorPos,
    rawScrollTop: initialViewState?.rawScrollTop ?? 0,
    rawCursorPos: initialViewState?.rawCursorPos,
    isRawMode: initialViewState?.isRawMode ?? false,
  });
  const viewStateRestoredRef = useRef(false);

  // Keep viewStateRef.isRawMode synced and notify parent of live Raw mode changes
  useEffect(() => {
    viewStateRef.current.isRawMode = isRawMode;
    onRawModeChangeRef.current?.(isRawMode);
  }, [isRawMode]);

  useEffect(() => {
    return () => {
      if (scrollContainerRef.current && !viewStateRef.current.isRawMode) {
        viewStateRef.current.scrollTop = scrollContainerRef.current.scrollTop;
      }
      if (editorRef.current && !editorRef.current.isDestroyed) {
        viewStateRef.current.cursorPos = editorRef.current.state.selection.from;
      }
      if (rawEditorRef.current) {
        viewStateRef.current.rawScrollTop = rawEditorRef.current.getScrollTop();
        viewStateRef.current.rawCursorPos = rawEditorRef.current.getCursorPos();
      }
      onSaveViewStateRef.current?.({ ...viewStateRef.current });
    };
  }, []);

  const filePathRef = useRef(filePath);
  const workspaceTreeRef = useRef(workspaceTree ?? null);
  const workspacePathRef = useRef(workspacePath);
  const onOpenFileRef = useRef(onOpenFile);
  const onOpenExternalRef = useRef(onOpenExternal);
  const peopleRef = useRef<Person[]>(people);
  const peopleFolderRef = useRef<string>(peopleFolder);
  const personClickBehaviorRef = useRef<PersonClickBehavior>(personClickBehavior);
  const onInspectPersonRef = useRef(onInspectPerson);
  const onQuickCreatePersonRef = useRef(onQuickCreatePerson);
  const onRequestCreatePersonModalRef = useRef(onRequestCreatePersonModal);
  const isAtTriggeredRef = useRef(false);
  const handleOpenLinkModalRef = useRef<() => void>(() => {});
  const rawEditorRef = useRef<RawMarkdownEditorHandle>(null);

  const [mentionState, setMentionState] = useState<{
    mode: 'wysiwyg' | 'raw';
    from: number;
    to: number;
    query: string;
    coords: MentionCoords;
  } | null>(null);
  const [mentionSelectedIndex, setMentionSelectedIndex] = useState(0);
  const mentionStateRef = useRef(mentionState);
  mentionStateRef.current = mentionState;
  const mentionSelectedIndexRef = useRef(mentionSelectedIndex);
  mentionSelectedIndexRef.current = mentionSelectedIndex;
  const dismissedMentionFromRef = useRef<number | null>(null);
  const handleMentionKeyDownRef = useRef<(event: KeyboardEvent) => boolean>(() => false);

  const mentionNotes = useMemo(
    () => collectWorkspaceNotes(workspaceTree ?? null, peopleFolder),
    [workspaceTree, peopleFolder]
  );

  const mentionFiles = useMemo(
    () => collectWorkspaceFiles(workspaceTree ?? null, peopleFolder),
    [workspaceTree, peopleFolder]
  );

  const mentionItems = useMemo(
    () =>
      mentionState
        ? buildMentionItems(mentionState.query, people, mentionNotes, mentionFiles)
        : [],
    [mentionState, people, mentionNotes, mentionFiles]
  );
  const mentionItemsRef = useRef<MentionItem[]>(mentionItems);
  mentionItemsRef.current = mentionItems;

  useEffect(() => {
    setMentionSelectedIndex(0);
  }, [mentionState?.query, mentionState?.from]);

  const isDirtyRef = useRef(isDirty);
  const autoSaveRef = useRef(autoSave);
  const autoSaveModeRef = useRef<'blur' | 'debounce'>(autoSaveMode);
  const spellcheckModeRef = useRef<SpellcheckMode>(spellcheckMode);
  const smartTypographyRef = useRef<boolean>(smartTypography);

  useEffect(() => {
    filePathRef.current = filePath;
    workspaceTreeRef.current = workspaceTree ?? null;
    workspacePathRef.current = workspacePath;
    onOpenFileRef.current = onOpenFile;
    onOpenExternalRef.current = onOpenExternal;
    peopleRef.current = people;
    peopleFolderRef.current = peopleFolder;
    personClickBehaviorRef.current = personClickBehavior;
    onInspectPersonRef.current = onInspectPerson;
    onQuickCreatePersonRef.current = onQuickCreatePerson;
    onRequestCreatePersonModalRef.current = onRequestCreatePersonModal;
    isDirtyRef.current = isDirty;
    autoSaveRef.current = autoSave;
    autoSaveModeRef.current = autoSaveMode;
    spellcheckModeRef.current = spellcheckMode;
    smartTypographyRef.current = smartTypography;
  }, [
    filePath,
    workspaceTree,
    workspacePath,
    onOpenFile,
    onOpenExternal,
    people,
    peopleFolder,
    personClickBehavior,
    onInspectPerson,
    onQuickCreatePerson,
    onRequestCreatePersonModal,
    isDirty,
    autoSave,
    autoSaveMode,
    spellcheckMode,
    smartTypography,
  ]);

  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkSelectedText, setLinkSelectedText] = useState('');

  // Extract initial frontmatter, body, and original file formatting
  const initialParsed = useMemo(() => parseFrontmatter(content), []);
  const [frontmatter, setFrontmatter] = useState<string | null>(initialParsed.frontmatter);
  const [showProperties, setShowProperties] = useState(false);

  const fileFormatRef = useRef<FileFormatInfo>(detectFileFormat(content));
  const rawPrefixRef = useRef<string | null>(initialParsed.rawPrefix);
  const frontmatterDirtyRef = useRef<boolean>(false);
  const frontmatterRef = useRef<string | null>(initialParsed.frontmatter);
  const originalDiskContentRef = useRef<string>(content);
  const lastLoadedContentRef = useRef<string>(content);
  const baselineBodyRef = useRef<string | null>(null);
  const prevIsDirtyRef = useRef<boolean>(isDirty);

  // Always start collapsed when switching to another file
  useEffect(() => {
    setShowProperties(false);
  }, [filePath]);

  const handlePasteImageRef = useRef<(file: File) => Promise<void>>(() => Promise.resolve());
  const editorRef = useRef<Editor | null>(null);

  const getCurrentDoc = useCallback(() => {
    if (isRawMode) {
      return rawText;
    }
    if (!isDirtyRef.current) {
      return originalDiskContentRef.current;
    }
    const ed = editorRef.current;
    const bodyMd = ed && !ed.isDestroyed ? cleanMarkdownOutput((ed.storage as any).markdown.getMarkdown()) : '';
    return applyFileFormat(
      combineFrontmatter(frontmatterRef.current, bodyMd, rawPrefixRef.current, frontmatterDirtyRef.current),
      fileFormatRef.current
    );
  }, [isRawMode, rawText, frontmatter]);

  const triggerSave = useCallback(() => {
    if (!isDirtyRef.current) return;
    const doc = getCurrentDoc();
    onSave(doc);
  }, [getCurrentDoc, onSave]);

  const triggerSaveRef = useRef(triggerSave);
  useEffect(() => {
    triggerSaveRef.current = triggerSave;
  }, [triggerSave]);

  // Auto-save on window blur, beforeunload, or unmount
  useEffect(() => {
    const canAutoSave = () =>
      autoSaveRef.current && isDirtyRef.current && !filePathRef.current.startsWith('untitled-');
    const handleWindowBlur = () => {
      if (canAutoSave() && autoSaveModeRef.current === 'blur') {
        triggerSaveRef.current();
      }
    };
    const handleBeforeUnload = () => {
      if (canAutoSave()) {
        triggerSaveRef.current();
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (canAutoSave()) {
        triggerSaveRef.current();
      }
    };
  }, []);

  // Debounced auto-save when autoSaveMode === 'debounce'
  useEffect(() => {
    if (!autoSave || autoSaveMode !== 'debounce' || !isDirty || filePath.startsWith('untitled-')) return;
    const timer = window.setTimeout(() => {
      if (
        autoSaveRef.current &&
        autoSaveModeRef.current === 'debounce' &&
        isDirtyRef.current &&
        !filePathRef.current.startsWith('untitled-')
      ) {
        triggerSaveRef.current();
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [rawText, isDirty, autoSave, autoSaveMode, filePath]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        paragraph: false,
        orderedList: false,
        codeBlock: false,
        heading: {
          levels: [1, 2, 3, 4, 5, 6],
        },
      }),
      BlankLineParagraph,
      MermaidCodeBlock.configure({
        HTMLAttributes: {
          class: 'rounded-lg bg-zinc-900 p-4 font-mono text-xs my-3 text-zinc-200 border border-zinc-800',
        },
      }),
      SafeOrderedList,
      Markdown.configure({
        html: true,
        linkify: true,
        transformPastedText: true,
        transformCopiedText: true,
      }),
      HtmlComment,
      LocalPathLinkExtension,
      PersonMentionExtension.configure({
        getCurrentFilePath: () => filePathRef.current,
        getPeopleFolder: () => peopleFolderRef.current,
      }),
      DiagramEmbed.configure({
        getCurrentFilePath: () => filePathRef.current,
        getWorkspaceTree: () => workspaceTreeRef.current,
        onOpenFile: (targetPath: string) => onOpenFileRef.current?.(targetPath),
      }),
      SpellcheckExtension.configure({
        getMode: () => spellcheckModeRef.current,
      }),
      SmartTypographyExtension.configure({
        getEnabled: () => smartTypographyRef.current,
      }),
      SearchHighlightExtension,
      HeadingFoldExtension.configure({
        getStorageKey: () => foldStorageKeyRef.current,
        onFoldStateChange: (summary) => setFoldSummary(summary),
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
      PreservingTaskList.configure({
        HTMLAttributes: {
          class: 'space-y-1 my-2 list-none p-0',
        },
      }),
      TaskItem.configure({
        nested: true,
        HTMLAttributes: {
          class: 'flex items-start gap-2',
        },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        protocols: ['file'],
        isAllowedUri: (url, ctx) => isAllowedTipTapLinkUri(url, ctx.defaultValidate),
        HTMLAttributes: {
          class: 'text-sky-400 underline cursor-pointer hover:text-sky-300',
        },
      }),
      Placeholder.configure({
        placeholder: 'Start writing clean Markdown here... Type @ to mention people or link notes',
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
          'focus:outline-none min-h-[500px] text-zinc-200 max-w-4xl mx-auto py-4 pl-8 pr-6 leading-relaxed prose prose-invert prose-headings:text-zinc-100 prose-p:my-2 prose-ul:my-2 prose-ol:my-2',
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (items) {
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
        }
        const plainText = event.clipboardData?.getData('text/plain');
        if (
          plainText &&
          !plainText.includes('\n') &&
          isAbsoluteLocalTarget(stripSurroundingQuotes(plainText))
        ) {
          const fromPath =
            filePathRef.current && !filePathRef.current.startsWith('untitled-')
              ? filePathRef.current
              : 'untitled.md';
          const { label, href } = buildLocalLinkInsertion(
            plainText,
            workspacePathRef.current,
            fromPath
          );
          const ed = editorRef.current;
          if (ed && !ed.isDestroyed) {
            event.preventDefault();
            if (!ed.state.selection.empty) {
              ed.chain().focus().setLink({ href }).run();
            } else {
              ed.chain()
                .focus()
                .insertContent({
                  type: 'text',
                  text: label,
                  marks: [{ type: 'link', attrs: { href } }],
                })
                .unsetMark('link')
                .run();
            }
            return true;
          }
        }
        // Prevent tiptap-markdown's transformPastedText from turning pasted dates
        // (e.g. "02. Dez 2026") into an ordered list item that drops the day prefix in bullet lists
        if (plainText && isDateText(plainText)) {
          event.preventDefault();
          view.dispatch(view.state.tr.insertText(plainText));
          return true;
        }
        return false;
      },
      handleKeyDown: (_view, event) => {
        // Layout-independent formatting & list shortcuts (uses event.code for Digit7/8/9
        // so Ctrl+Shift+7/8/9 work reliably on German QWERTZ and other non-US keyboards
        // under WebKitGTK/WebView2, and rebinds Strikethrough & Code Block off shadowed keys).
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey) {
          const ed = editorRef.current;
          if (ed && !ed.isDestroyed) {
            if (event.code === 'Digit7') {
              event.preventDefault();
              ed.chain().focus().toggleOrderedList().run();
              return true;
            }
            if (event.code === 'Digit8') {
              event.preventDefault();
              ed.chain().focus().toggleBulletList().run();
              return true;
            }
            if (event.code === 'Digit9') {
              event.preventDefault();
              ed.chain().focus().toggleTaskList().run();
              return true;
            }
            const lowerKey = event.key.toLowerCase();
            if (lowerKey === 'x') {
              event.preventDefault();
              ed.chain().focus().toggleStrike().run();
              return true;
            }
            if (lowerKey === 'e') {
              event.preventDefault();
              ed.chain().focus().toggleCodeBlock().run();
              return true;
            }
          }
        }

        if (mentionStateRef.current && mentionStateRef.current.mode === 'wysiwyg') {
          if (handleMentionKeyDownRef.current(event)) {
            return true;
          }
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a');
        const bareLocalEl = anchor ? null : (target?.closest('[data-local-path]') as HTMLElement | null);
        const href = anchor?.getAttribute('href') || bareLocalEl?.getAttribute('data-local-path');
        if (href) {
          event.preventDefault();
          if (isWebUrl(href)) {
            openURL(href.startsWith('www.') ? `https://${href}` : href);
          } else if (isAbsoluteLocalTarget(href)) {
            const relInWs = tryRelativizeLocalPathToWorkspace(href, workspacePathRef.current);
            if (relInWs && onOpenFileRef.current) {
              onOpenFileRef.current(relInWs);
            } else {
              onOpenExternalRef.current?.(href);
            }
          } else {
            const cleanHref = href.split(/[?#]/)[0];
            const fromPath =
              filePathRef.current && !filePathRef.current.startsWith('untitled-')
                ? filePathRef.current
                : 'untitled.md';
            const resolved = resolveRelativePath(fromPath, cleanHref);
            if (
              isPersonPath(resolved, peopleFolderRef.current) &&
              onInspectPersonRef.current
            ) {
              const modKey = event.ctrlKey || event.metaKey;
              const openNoteDirectly =
                (personClickBehaviorRef.current === 'note') !== modKey;
              if (openNoteDirectly) {
                onOpenFileRef.current?.(resolved);
              } else {
                onInspectPersonRef.current(resolved);
              }
            } else if (onOpenFileRef.current) {
              onOpenFileRef.current(resolved);
            }
          }
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor }) => {
      baselineBodyRef.current = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
    },
    onUpdate: ({ editor, transaction }) => {
      const bodyMd = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());

      // Ignore non-user mount/plugin normalization transactions (e.g. fixTables, autolink)
      // when the document is clean and the user has not focused or pasted/dropped into the editor.
      if (
        !isDirtyRef.current &&
        !editor.isFocused &&
        !transaction.getMeta('paste') &&
        !transaction.getMeta('drop') &&
        !transaction.getMeta('uiEvent')
      ) {
        baselineBodyRef.current = bodyMd;
        return;
      }

      // If the user undid all edits back to the initial baseline (and frontmatter is untouched),
      // restore the exact untouched disk content so isDirty cleanly returns to false.
      if (
        !frontmatterDirtyRef.current &&
        baselineBodyRef.current !== null &&
        bodyMd === baselineBodyRef.current
      ) {
        setRawText(originalDiskContentRef.current);
        onContentChange(originalDiskContentRef.current);
        return;
      }

      const fullDoc = applyFileFormat(
        combineFrontmatter(
          frontmatterRef.current,
          bodyMd,
          rawPrefixRef.current,
          frontmatterDirtyRef.current
        ),
        fileFormatRef.current
      );
      setRawText(fullDoc);
      onContentChange(fullDoc);
    },
    onBlur: () => {
      if (
        autoSaveRef.current &&
        autoSaveModeRef.current === 'blur' &&
        isDirtyRef.current &&
        !filePathRef.current.startsWith('untitled-')
      ) {
        triggerSaveRef.current();
      }
    },
  });

  editorRef.current = editor;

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

  // Refresh person-mention pill decorations when peopleFolder or filePath changes
  useEffect(() => {
    if (editorRef.current && !editorRef.current.isDestroyed) {
      const view = editorRef.current.view;
      view.dispatch(
        view.state.tr
          .setMeta(PERSON_MENTION_REFRESH_META, true)
          .setMeta('preventUpdate', true)
      );
    }
  }, [peopleFolder, filePath, editor]);

  // Close inline mention popover when switching Raw/WYSIWYG mode or file
  useEffect(() => {
    setMentionState(null);
    dismissedMentionFromRef.current = null;
  }, [isRawMode, filePath]);

  const applyMentionReplacement = useCallback(
    (
      target: { mode: 'wysiwyg' | 'raw'; from: number; to: number },
      label: string,
      href: string,
      addTrailingSpace: boolean
    ) => {
      dismissedMentionFromRef.current = null;
      setMentionState(null);

      if (target.mode === 'raw' && rawEditorRef.current) {
        const md = `[${label}](${href})${addTrailingSpace ? ' ' : ''}`;
        rawEditorRef.current.replaceRange(target.from, target.to, md);
        return;
      }

      const ed = editorRef.current;
      if (!ed || ed.isDestroyed) return;
      const contentNodes: any[] = [
        {
          type: 'text',
          text: label,
          marks: [{ type: 'link', attrs: { href } }],
        },
      ];
      if (addTrailingSpace) {
        contentNodes.push({ type: 'text', text: ' ', marks: [] });
      }
      ed.chain()
        .focus()
        .deleteRange({ from: target.from, to: target.to })
        .insertContent(contentNodes)
        .unsetMark('link')
        .run();
    },
    []
  );

  const handleSelectMentionItem = useCallback(
    async (item: MentionItem) => {
      const current = mentionStateRef.current;
      if (!current) return;
      const target = { mode: current.mode, from: current.from, to: current.to };

      if (item.kind === 'person') {
        const link = buildPersonLinkMarkdown(filePathRef.current, item.person);
        applyMentionReplacement(target, link.label, link.href, true);
        return;
      }

      if (item.kind === 'note') {
        const fromPath =
          filePathRef.current && !filePathRef.current.startsWith('untitled-')
            ? filePathRef.current
            : 'untitled.md';
        const href = computeRelativeLink(fromPath, item.note.path);
        const cleanLabel = item.note.name.replace(/\.(md|markdown)$/i, '');
        applyMentionReplacement(target, cleanLabel, href, false);
        return;
      }

      if (item.kind === 'file') {
        const fromPath =
          filePathRef.current && !filePathRef.current.startsWith('untitled-')
            ? filePathRef.current
            : 'untitled.md';
        const href = computeRelativeLink(fromPath, item.file.path);
        applyMentionReplacement(target, item.file.name, href, false);
        return;
      }

      if (item.kind === 'create-person') {
        if (!onQuickCreatePersonRef.current) return;
        const created = await onQuickCreatePersonRef.current(item.name);
        if (created) {
          const link = buildPersonLinkMarkdown(filePathRef.current, created);
          applyMentionReplacement(target, link.label, link.href, true);
        }
      }
    },
    [applyMentionReplacement]
  );

  const handleOpenFullCreateFromMention = useCallback(
    (name: string) => {
      const current = mentionStateRef.current;
      if (!current || !onRequestCreatePersonModalRef.current) return;
      const target = { mode: current.mode, from: current.from, to: current.to };
      setMentionState(null);
      onRequestCreatePersonModalRef.current(name, (created) => {
        const link = buildPersonLinkMarkdown(filePathRef.current, created);
        applyMentionReplacement(target, link.label, link.href, true);
      });
    },
    [applyMentionReplacement]
  );

  const handleMentionKeyDown = useCallback(
    (event: KeyboardEvent): boolean => {
      const current = mentionStateRef.current;
      if (!current) return false;
      const items = mentionItemsRef.current;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (items.length > 0) {
          setMentionSelectedIndex((prev) => (prev + 1) % items.length);
        }
        return true;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (items.length > 0) {
          setMentionSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
        }
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (items.length > 0) {
          event.preventDefault();
          const chosen = items[mentionSelectedIndexRef.current] || items[0];
          if (chosen) {
            void handleSelectMentionItem(chosen);
          }
          return true;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        dismissedMentionFromRef.current = current.from;
        setMentionState(null);
        return true;
      }
      return false;
    },
    [handleSelectMentionItem]
  );

  handleMentionKeyDownRef.current = handleMentionKeyDown;

  const handleRawMentionStateChange = useCallback((rawState: RawMentionState | null) => {
    if (!rawState) {
      setMentionState((prev) => (prev?.mode === 'raw' ? null : prev));
      dismissedMentionFromRef.current = null;
      return;
    }
    if (dismissedMentionFromRef.current === rawState.from) {
      return;
    }
    setMentionState({
      mode: 'raw',
      from: rawState.from,
      to: rawState.to,
      query: rawState.query,
      coords: rawState.coords,
    });
  }, []);

  // Track inline `@query` mentions in TipTap WYSIWYG mode
  useEffect(() => {
    if (!editor || editor.isDestroyed || isRawMode) return;

    const syncWysiwygMention = () => {
      if (!editor.isFocused) return;
      const { selection } = editor.state;
      if (!selection.empty) {
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
        return;
      }
      const { $from } = selection;
      if ($from.parent.type.name === 'codeBlock') {
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
        return;
      }
      const marks = $from.marks();
      if (marks.some((m) => m.type.name === 'code' || m.type.name === 'link')) {
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
        return;
      }

      const blockStart = $from.start();
      const parentOffset = $from.parentOffset;

      // Only scan the contiguous unmarked text run after the last link, inline code, or inline atom
      // so already-inserted `[@Name](...)` mentions never re-trigger the autocomplete popover.
      let runText = '';
      let runStartOffset = 0;
      let offset = 0;
      $from.parent.forEach((child) => {
        if (offset >= parentOffset) return;
        const childEnd = offset + child.nodeSize;
        const hasBlockingMark =
          !child.isText ||
          child.marks.some((m) => m.type.name === 'link' || m.type.name === 'code');

        if (hasBlockingMark) {
          runText = '';
          runStartOffset = Math.min(childEnd, parentOffset);
        } else {
          const takeLen = Math.min(child.nodeSize, parentOffset - offset);
          runText += (child.text || '').slice(0, takeLen);
        }
        offset = childEnd;
      });

      const atIdx = runText.lastIndexOf('@');
      if (atIdx === -1) {
        dismissedMentionFromRef.current = null;
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
        return;
      }

      const charBefore = atIdx > 0 ? runText[atIdx - 1] : '';
      const query = runText.slice(atIdx + 1);
      const validBefore =
        (atIdx === 0 && runStartOffset === 0) || /[\s(/]/.test(charBefore);
      const validQuery = query.length <= 80 && !/[\[\]()`\n\0]/.test(query);

      if (!validBefore || !validQuery) {
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
        return;
      }

      const atPos = blockStart + runStartOffset + atIdx;
      if (dismissedMentionFromRef.current === atPos) {
        return;
      }

      try {
        const coords = editor.view.coordsAtPos(atPos);
        setMentionState({
          mode: 'wysiwyg',
          from: atPos,
          to: $from.pos,
          query,
          coords: { top: coords.top, bottom: coords.bottom, left: coords.left },
        });
      } catch {
        setMentionState((prev) => (prev?.mode === 'wysiwyg' ? null : prev));
      }
    };

    editor.on('update', syncWysiwygMention);
    editor.on('selectionUpdate', syncWysiwygMention);
    return () => {
      editor.off('update', syncWysiwygMention);
      editor.off('selectionUpdate', syncWysiwygMention);
    };
  }, [editor, isRawMode]);

  // Load EN+DE dictionaries and refresh spellcheck decorations on mode/dictionary changes
  const refreshSpellcheck = useCallback(() => {
    if (editorRef.current && !editorRef.current.isDestroyed) {
      const view = editorRef.current.view;
      view.dispatch(
        view.state.tr
          .setMeta(spellcheckPluginKey, { refresh: true })
          .setMeta('preventUpdate', true)
      );
    }
  }, []);

  useEffect(() => {
    if (spellcheckMode !== 'off') {
      spellchecker.ensureLoaded();
    }
    const unsub = spellchecker.subscribe(refreshSpellcheck);
    refreshSpellcheck();
    return unsub;
  }, [spellcheckMode, editor, refreshSpellcheck]);

  const handleEditorContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const target = e.target as HTMLElement | null;
      const ed = editorRef.current;

      // 1. Check for misspelled word under cursor
      let spell:
        | { word: string; from: number; to: number; suggestions: string[] }
        | undefined;
      const spellEl = target?.closest('.spell-error') as HTMLElement | null;
      if (spellEl) {
        const word = spellEl.getAttribute('data-spell-word');
        const from = Number(spellEl.getAttribute('data-spell-from'));
        const to = Number(spellEl.getAttribute('data-spell-to'));
        if (word && !Number.isNaN(from) && !Number.isNaN(to)) {
          spell = {
            word,
            from,
            to,
            suggestions: spellchecker.getSuggestions(word, spellcheckModeRef.current),
          };
        }
      }

      // 2. Check for link or bare local path under cursor
      let link:
        | {
            href: string;
            text: string;
            isExternal: boolean;
            isLocalPath?: boolean;
            isBareLocal?: boolean;
            pos: number | null;
          }
        | undefined;
      const anchorEl = target?.closest('a') as HTMLAnchorElement | null;
      const bareLocalEl = anchorEl
        ? null
        : (target?.closest('[data-local-path]') as HTMLElement | null);
      const linkEl = anchorEl || bareLocalEl;
      if (linkEl) {
        const href =
          anchorEl?.getAttribute('href') || bareLocalEl?.getAttribute('data-local-path') || '';
        if (href) {
          let pos: number | null = null;
          if (ed && !ed.isDestroyed) {
            const coords = ed.view.posAtCoords({ left: e.clientX, top: e.clientY });
            if (coords) pos = coords.pos;
          }
          const isExternal = isWebUrl(href);
          const isLocalPath = !isExternal && isAbsoluteLocalTarget(href);
          link = {
            href,
            text: (linkEl.textContent || '').trim(),
            isExternal,
            isLocalPath,
            isBareLocal: Boolean(bareLocalEl),
            pos,
          };
        }
      }

      // 3. Read current text selection
      let hasSelection = false;
      let selectedText = '';
      if (ed && !ed.isDestroyed) {
        const { from, to } = ed.state.selection;
        if (from !== to) {
          hasSelection = true;
          selectedText = ed.state.doc.textBetween(from, to, '\n');
        }
      }

      setLinkTooltip(null);
      hoveredAnchorRef.current = null;

      setEditorMenu({
        x: e.clientX,
        y: e.clientY,
        spell,
        link,
        hasSelection,
        selectedText,
      });
    },
    []
  );

  const handleEditorMouseMove = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const anchorEl = target?.closest('a') as HTMLAnchorElement | null;
    const bareLocalEl = anchorEl
      ? null
      : (target?.closest('[data-local-path]') as HTMLElement | null);
    const linkEl = anchorEl || bareLocalEl;

    if (!linkEl) {
      if (hoveredAnchorRef.current !== null) {
        hoveredAnchorRef.current = null;
        setLinkTooltip(null);
      }
      return;
    }

    if (hoveredAnchorRef.current === linkEl) {
      return;
    }

    const href =
      anchorEl?.getAttribute('href') || bareLocalEl?.getAttribute('data-local-path') || '';
    if (!href) {
      hoveredAnchorRef.current = null;
      setLinkTooltip(null);
      return;
    }

    hoveredAnchorRef.current = linkEl;
    const isExternal = isWebUrl(href);
    const isLocalAbs = !isExternal && isAbsoluteLocalTarget(href);
    let displayUrl = href;
    let matchedPerson: Person | undefined;
    if (isExternal) {
      displayUrl = href.startsWith('www.') ? `https://${href}` : href;
    } else if (isLocalAbs) {
      displayUrl = fileUriToDisplayPath(href);
    } else {
      try {
        const cleanHref = href.split(/[?#]/)[0];
        const fromPath =
          filePathRef.current && !filePathRef.current.startsWith('untitled-')
            ? filePathRef.current
            : 'untitled.md';
        displayUrl = resolveRelativePath(fromPath, cleanHref);
        if (isPersonPath(displayUrl, peopleFolderRef.current)) {
          matchedPerson = peopleRef.current.find(
            (p) => p.path.toLowerCase() === displayUrl.toLowerCase()
          );
        }
      } catch {
        displayUrl = href;
      }
    }

    const rect = linkEl.getBoundingClientRect();
    const placeAbove = rect.top > (matchedPerson ? 140 : 96);
    const maxTooltipWidth = Math.min(matchedPerson ? 320 : 560, window.innerWidth - 24);
    const x = Math.max(12, Math.min(rect.left, window.innerWidth - maxTooltipWidth - 12));
    const y = placeAbove ? rect.top - 8 : rect.bottom + 8;

    setLinkTooltip({
      url: displayUrl,
      isExternal,
      person: matchedPerson,
      x,
      y,
      placeAbove,
    });
  }, []);

  const handleEditorMouseLeave = useCallback(() => {
    if (hoveredAnchorRef.current !== null) {
      hoveredAnchorRef.current = null;
      setLinkTooltip(null);
    }
  }, []);

  // Extract headings live from TipTap ProseMirror document in WYSIWYG mode
  const syncWysiwygHeadings = useCallback(() => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const found: OutlineHeading[] = [];
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading') {
        const text = node.textContent.trim();
        if (text) {
          found.push({
            id: `pm-${pos}-${found.length}`,
            level: Number(node.attrs.level) || 1,
            text,
            pos,
          });
        }
      }
    });
    setWysiwygHeadings(found);

    // Track active heading by cursor position
    const cursorPos = ed.state.selection.from;
    let active: string | null = null;
    for (const h of found) {
      if (h.pos !== undefined && h.pos <= cursorPos) {
        active = h.id;
      } else {
        break;
      }
    }
    if (active) setActiveHeadingId(active);
  }, []);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    syncWysiwygHeadings();
    editor.on('update', syncWysiwygHeadings);
    editor.on('selectionUpdate', syncWysiwygHeadings);
    return () => {
      editor.off('update', syncWysiwygHeadings);
      editor.off('selectionUpdate', syncWysiwygHeadings);
    };
  }, [editor, syncWysiwygHeadings]);

  // Scroll to target line when opened from Global Search
  useEffect(() => {
    if (!cursorLine || cursorLine < 1) return;
    if (isRawMode) {
      requestAnimationFrame(() => {
        rawEditorRef.current?.scrollToLine(cursorLine);
      });
      return;
    }
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const lines = rawText.split(/\r?\n/);
    const targetLineText = (lines[cursorLine - 1] || '').trim().replace(/^#+\s+|^[-*+]\s+(?:\[[ xX]\]\s+)?|^>\s+/, '').trim();
    requestAnimationFrame(() => {
      if (!ed || ed.isDestroyed) return;
      let targetPos: number | null = null;
      if (targetLineText) {
        const needle = targetLineText.slice(0, 60).toLowerCase();
        ed.state.doc.descendants((node, pos) => {
          if (targetPos !== null) return false;
          if (node.isTextblock && node.textContent.toLowerCase().includes(needle)) {
            targetPos = pos + 1;
            return false;
          }
          return true;
        });
      }
      if (targetPos !== null) {
        unfoldHeadingContainingPos(ed, targetPos, foldStorageKeyRef.current);
        ed.chain().focus().setTextSelection(Math.min(targetPos, ed.state.doc.content.size)).run();
        const dom = ed.view.domAtPos(targetPos).node as HTMLElement | null;
        const el = dom?.nodeType === Node.ELEMENT_NODE ? dom : dom?.parentElement;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (scrollContainerRef.current && lines.length > 1) {
        const ratio = Math.min(1, Math.max(0, (cursorLine - 1) / (lines.length - 1)));
        scrollContainerRef.current.scrollTop = Math.round(
          ratio * Math.max(0, scrollContainerRef.current.scrollHeight - scrollContainerRef.current.clientHeight)
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursorLine, cursorLineNonce, editor, isRawMode]);

  // Restore saved per-tab scroll & cursor position when switching back to an open tab
  useEffect(() => {
    if (viewStateRestoredRef.current || !initialViewState) return;
    if (isRawMode) {
      if (!rawEditorRef.current) return;
      viewStateRestoredRef.current = true;
      requestAnimationFrame(() => {
        if (initialViewState.rawCursorPos !== undefined) {
          rawEditorRef.current?.setCursorPos(initialViewState.rawCursorPos);
        }
        if (initialViewState.rawScrollTop !== undefined && initialViewState.rawScrollTop > 0) {
          rawEditorRef.current?.setScrollTop(initialViewState.rawScrollTop);
        }
      });
      return;
    }
    if (!editor || editor.isDestroyed) return;
    viewStateRestoredRef.current = true;
    requestAnimationFrame(() => {
      if (editor && !editor.isDestroyed && initialViewState.cursorPos !== undefined) {
        const pos = Math.max(0, Math.min(initialViewState.cursorPos, editor.state.doc.content.size));
        editor.commands.setTextSelection(pos);
      }
      requestAnimationFrame(() => {
        if (scrollContainerRef.current && initialViewState.scrollTop > 0) {
          scrollContainerRef.current.scrollTop = initialViewState.scrollTop;
        }
      });
    });
  }, [editor, isRawMode, initialViewState]);

  const rawHeadings = useMemo(
    () => (isRawMode ? extractMarkdownHeadings(rawText) : []),
    [isRawMode, rawText]
  );

  const outlineHeadings = isRawMode ? rawHeadings : wysiwygHeadings;

  // Update active heading when scrolling/moving cursor in Raw mode
  useEffect(() => {
    if (!isRawMode) return;
    let active: string | null = null;
    for (const h of rawHeadings) {
      if (h.line !== undefined && h.line <= rawActiveLine) {
        active = h.id;
      } else {
        break;
      }
    }
    setActiveHeadingId(active || rawHeadings[0]?.id || null);
  }, [isRawMode, rawHeadings, rawActiveLine]);

  // Track active heading on scroll in WYSIWYG mode (and dismiss link tooltip)
  const handleWysiwygScroll = useCallback(() => {
    handleEditorMouseLeave();
    if (isRawMode) return;
    const container = scrollContainerRef.current;
    if (container) {
      viewStateRef.current.scrollTop = container.scrollTop;
    }
    const ed = editorRef.current;
    if (!container || !ed || ed.isDestroyed || wysiwygHeadings.length === 0) return;

    const containerTop = container.getBoundingClientRect().top;
    let active: string | null = wysiwygHeadings[0].id;
    for (const h of wysiwygHeadings) {
      if (h.pos === undefined) continue;
      const dom = ed.view.nodeDOM(h.pos) as HTMLElement | null;
      if (!dom || typeof dom.getBoundingClientRect !== 'function') continue;
      const rect = dom.getBoundingClientRect();
      // Ignore folded (hidden) headings whose height is 0
      if (rect.height === 0) continue;
      if (rect.top <= containerTop + 88) {
        active = h.id;
      } else {
        break;
      }
    }
    setActiveHeadingId(active);
  }, [handleEditorMouseLeave, isRawMode, wysiwygHeadings]);

  // Jump smoothly to clicked heading (auto-unfolding collapsed chapters in WYSIWYG mode)
  const handleSelectOutlineHeading = useCallback(
    (heading: OutlineHeading) => {
      setActiveHeadingId(heading.id);
      if (isRawMode) {
        if (heading.line !== undefined) {
          rawEditorRef.current?.scrollToLine(heading.line);
        }
        return;
      }
      const ed = editorRef.current;
      if (!ed || ed.isDestroyed || heading.pos === undefined) return;

      // Unfold any collapsed parent chapter containing this heading
      unfoldHeadingContainingPos(ed, heading.pos, foldStorageKeyRef.current);

      const targetPos = Math.min(heading.pos + 1, ed.state.doc.content.size);
      ed.chain().focus().setTextSelection(targetPos).run();

      requestAnimationFrame(() => {
        const dom = ed.view.nodeDOM(heading.pos!) as HTMLElement | null;
        if (dom && typeof dom.scrollIntoView === 'function') {
          dom.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    },
    [isRawMode]
  );

  const getEditorMenuItems = (): (ContextMenuItem | 'separator')[] => {
    if (!editorMenu) return [];
    const items: (ContextMenuItem | 'separator')[] = [];

    if (editorMenu.spell) {
      const sp = editorMenu.spell;
      if (sp.suggestions.length > 0) {
        for (const suggestion of sp.suggestions) {
          items.push({
            label: suggestion,
            icon: <Check className="w-3.5 h-3.5 text-emerald-400" />,
            onClick: () => {
              if (editorRef.current && !editorRef.current.isDestroyed) {
                editorRef.current
                  .chain()
                  .focus()
                  .insertContentAt({ from: sp.from, to: sp.to }, suggestion)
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
          label: `Add "${sp.word}" to Dictionary`,
          icon: <BookPlus className="w-3.5 h-3.5 text-blue-400" />,
          onClick: () => spellchecker.addPersonalWord(sp.word),
        },
        {
          label: `Ignore "${sp.word}"`,
          icon: <EyeOff className="w-3.5 h-3.5 text-zinc-400" />,
          onClick: () => spellchecker.ignoreWord(sp.word),
        },
        'separator'
      );
    }

    if (editorMenu.link) {
      const lk = editorMenu.link;
      const isLocalAbs = Boolean(lk.isLocalPath);
      const resolvedLocal =
        !lk.isExternal && !isLocalAbs
          ? resolveRelativePath(
              filePathRef.current && !filePathRef.current.startsWith('untitled-')
                ? filePathRef.current
                : 'untitled.md',
              lk.href.split(/[?#]/)[0]
            )
          : '';
      const isPersonLink =
        !lk.isExternal && !isLocalAbs && isPersonPath(resolvedLocal, peopleFolderRef.current);

      if (isPersonLink && onInspectPersonRef.current) {
        items.push({
          label: 'Inspect in People Sidebar',
          icon: <User className="w-3.5 h-3.5 text-indigo-400" />,
          onClick: () => {
            onInspectPersonRef.current?.(resolvedLocal);
          },
        });
      }

      items.push(
        {
          label: isPersonLink
            ? 'Open Person Note'
            : isLocalAbs
              ? 'Open in Default App'
              : 'Open Link',
          icon: <ExternalLink className="w-3.5 h-3.5 text-blue-400" />,
          onClick: () => {
            if (lk.isExternal) {
              const url = lk.href.startsWith('www.') ? `https://${lk.href}` : lk.href;
              openURL(url);
            } else if (isLocalAbs) {
              const relInWs = tryRelativizeLocalPathToWorkspace(
                lk.href,
                workspacePathRef.current
              );
              if (relInWs && onOpenFileRef.current) {
                onOpenFileRef.current(relInWs);
              } else {
                onOpenExternalRef.current?.(lk.href);
              }
            } else if (onOpenFileRef.current) {
              onOpenFileRef.current(resolvedLocal);
            }
          },
        },
        {
          label: lk.isExternal ? 'Copy Link URL' : 'Copy Link Target',
          icon: <Copy className="w-3.5 h-3.5 text-emerald-400" />,
          onClick: () => {
            navigator.clipboard.writeText(lk.href).catch(() => {});
          },
        }
      );

      if (lk.text) {
        items.push({
          label: 'Copy Link Text',
          icon: <Link2 className="w-3.5 h-3.5 text-zinc-300" />,
          onClick: () => {
            navigator.clipboard.writeText(lk.text).catch(() => {});
          },
        });
      }

      if (!lk.isBareLocal) {
        items.push({
          label: 'Remove Link',
          icon: <Unlink className="w-3.5 h-3.5 text-amber-400" />,
          onClick: () => {
            const ed = editorRef.current;
            if (!ed || ed.isDestroyed) return;
            const chain = ed.chain().focus();
            if (lk.pos !== null) {
              chain.setTextSelection(lk.pos).extendMarkRange('link').unsetLink().run();
            } else {
              chain.extendMarkRange('link').unsetLink().run();
            }
          },
        });
      }

      items.push('separator');
    }

    items.push(
      {
        label: 'Cut',
        icon: <Scissors className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+X',
        disabled: !editorMenu.hasSelection,
        onClick: () => {
          const ed = editorRef.current;
          if (!ed || ed.isDestroyed || !editorMenu.hasSelection) return;
          navigator.clipboard.writeText(editorMenu.selectedText).catch(() => {});
          ed.chain().focus().deleteSelection().run();
        },
      },
      {
        label: 'Copy',
        icon: <Copy className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+C',
        disabled: !editorMenu.hasSelection,
        onClick: () => {
          if (!editorMenu.hasSelection) return;
          navigator.clipboard.writeText(editorMenu.selectedText).catch(() => {});
        },
      },
      {
        label: 'Paste',
        icon: <ClipboardPaste className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+V',
        onClick: () => {
          const ed = editorRef.current;
          if (!ed || ed.isDestroyed) return;
          navigator.clipboard
            .readText()
            .then((text) => {
              if (!text) return;
              if (isDateText(text)) {
                ed.view.dispatch(ed.view.state.tr.insertText(text));
                ed.commands.focus();
              } else {
                ed.chain().focus().insertContent(text).run();
              }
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
          if (editorRef.current && !editorRef.current.isDestroyed) {
            editorRef.current.chain().focus().selectAll().run();
          }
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

  const handleAddFrontmatter = useCallback(() => {
    const defaultFm = 'tags:\n  - \n';
    setFrontmatter(defaultFm);
    frontmatterRef.current = defaultFm;
    frontmatterDirtyRef.current = true;
    rawPrefixRef.current = null;
    setShowProperties(true);
    const bodyMd = isRawMode ? rawText : editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    const fullDoc = applyFileFormat(combineFrontmatter(defaultFm, bodyMd, null, true), fileFormatRef.current);
    if (isRawMode) setRawText(fullDoc);
    onContentChange(fullDoc);
  }, [isRawMode, rawText, editor, onContentChange]);

  const handleRemoveFrontmatter = useCallback(() => {
    setFrontmatter(null);
    frontmatterRef.current = null;
    frontmatterDirtyRef.current = true;
    rawPrefixRef.current = null;
    const bodyMd = isRawMode
      ? parseFrontmatter(rawText).body
      : editor
      ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown())
      : '';
    const fullDoc = applyFileFormat(bodyMd, fileFormatRef.current);
    if (isRawMode) setRawText(fullDoc);
    onContentChange(fullDoc);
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

  // Listen for external Markdown snippet insertion requests (e.g. from Calendar sidebar)
  useEffect(() => {
    const handleInsertMarkdown = (e: Event) => {
      const detail = (e as CustomEvent<{ markdown?: string }>).detail;
      const snippet = detail?.markdown;
      if (!snippet) return;

      if (isRawMode && rawEditorRef.current) {
        rawEditorRef.current.focus();
        rawEditorRef.current.insertText(`\n${snippet}\n`);
        return;
      }

      if (!editor || editor.isDestroyed) return;
      const prepared = preprocessMarkdown(snippet);
      const mdParser = (editor.storage as any)?.markdown?.parser;
      const parsedContent = mdParser && typeof mdParser.parse === 'function'
        ? mdParser.parse(prepared)
        : prepared;
      editor.chain().focus().insertContent(parsedContent).run();
    };

    const handleInsertInlineLink = (e: Event) => {
      const detail = (e as CustomEvent<{ label?: string; href?: string }>).detail;
      if (!detail?.label || !detail?.href) return;
      if (isRawMode && rawEditorRef.current) {
        rawEditorRef.current.focus();
        rawEditorRef.current.insertText(`[${detail.label}](${detail.href}) `);
        return;
      }
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .insertContent([
          {
            type: 'text',
            text: detail.label,
            marks: [{ type: 'link', attrs: { href: detail.href } }],
          },
          { type: 'text', text: ' ' },
        ])
        .run();
    };

    window.addEventListener('agy:insert-markdown', handleInsertMarkdown);
    window.addEventListener('agy:insert-inline-link', handleInsertInlineLink);
    return () => {
      window.removeEventListener('agy:insert-markdown', handleInsertMarkdown);
      window.removeEventListener('agy:insert-inline-link', handleInsertInlineLink);
    };
  }, [editor, isRawMode]);

  // Synchronize external file reloads or post-save clean state without triggering false dirty updates
  useEffect(() => {
    const justSaved = prevIsDirtyRef.current && !isDirty;
    prevIsDirtyRef.current = isDirty;

    if (justSaved && content === lastLoadedContentRef.current) {
      // File was just saved cleanly: refresh baselines to the newly saved content
      const parsed = parseFrontmatter(content);
      originalDiskContentRef.current = content;
      lastLoadedContentRef.current = content;
      fileFormatRef.current = detectFileFormat(content);
      rawPrefixRef.current = parsed.rawPrefix;
      frontmatterRef.current = parsed.frontmatter;
      frontmatterDirtyRef.current = false;
      if (editor && !editor.isDestroyed) {
        baselineBodyRef.current = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
      }
      return;
    }

    // Only reload TipTap when content actually changed externally (e.g. filesystem watcher)
    if (content === lastLoadedContentRef.current) {
      return;
    }

    lastLoadedContentRef.current = content;
    const { frontmatter: newFm, body: newBody, rawPrefix: newRawPrefix } = parseFrontmatter(content);
    setFrontmatter(newFm);
    frontmatterRef.current = newFm;
    setRawText(content);

    if (!isDirty) {
      originalDiskContentRef.current = content;
      fileFormatRef.current = detectFileFormat(content);
      rawPrefixRef.current = newRawPrefix;
      frontmatterDirtyRef.current = false;

      if (editor && !editor.isDestroyed) {
        const currentBody = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
        if (newBody !== currentBody) {
          editor.commands.setContent(preprocessMarkdown(newBody), { emitUpdate: false });
          baselineBodyRef.current = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
        }
      }
    }
  }, [content, filePath, editor, isDirty]);

  // Observe toolbar width for strictly single-row responsive layout
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setToolbarWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Close overflow formatting dropdown on outside click
  useEffect(() => {
    if (!isOverflowOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setIsOverflowOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOverflowOpen]);

  // Apply search query to active editor (WYSIWYG or Raw CodeMirror)
  const syncSearch = useCallback(
    (query: string, matchCase: boolean, targetIndex: number, scroll = true) => {
      if (isRawMode) {
        if (rawEditorRef.current) {
          const res = rawEditorRef.current.setSearch(query, matchCase, targetIndex);
          setMatchCount(res.total);
          setActiveMatchIndex(res.activeIndex);
          setMatchRatios(res.matchRatios);
        }
        return;
      }

      if (editorRef.current && !editorRef.current.isDestroyed) {
        const view = editorRef.current.view;
        view.dispatch(
          view.state.tr.setMeta(searchPluginKey, {
            query,
            caseSensitive: matchCase,
            activeIndex: targetIndex,
          })
        );
        const st = searchPluginKey.getState(view.state);
        const matches = st?.matches ?? [];
        setMatchCount(matches.length);
        setActiveMatchIndex(st?.activeIndex ?? 0);

        // Compute proportional vertical positions for the right-side SearchOverviewRuler
        if (matches.length === 0) {
          setMatchRatios([]);
        } else {
          const container = scrollContainerRef.current;
          const docSize = Math.max(1, view.state.doc.content.size);
          if (container) {
            const containerRect = container.getBoundingClientRect();
            const scrollHeight = Math.max(1, container.scrollHeight);
            const scrollTop = container.scrollTop;
            const ratios = matches.map((m) => {
              try {
                const coords = view.coordsAtPos(m.from);
                if (coords.top !== 0 || coords.bottom !== 0) {
                  const contentY = coords.top - containerRect.top + scrollTop;
                  return Math.max(0, Math.min(1, contentY / scrollHeight));
                }
              } catch {
                // fallback below for folded/unmounted positions
              }
              return Math.max(0, Math.min(1, m.from / docSize));
            });
            setMatchRatios(ratios);
          } else {
            setMatchRatios(matches.map((m) => Math.max(0, Math.min(1, m.from / docSize))));
          }
        }

        if (scroll && st && matches.length > 0) {
          const activeMatch = matches[st.activeIndex];
          if (activeMatch) {
            unfoldHeadingContainingPos(editorRef.current, activeMatch.from, foldStorageKeyRef.current);
          }
          scrollActiveSearchMatchIntoView(editorRef.current);
        }
      }
    },
    [isRawMode]
  );

  // Re-sync search highlights when toggling WYSIWYG <-> Raw while Find bar is open
  useEffect(() => {
    if (isFindOpen) {
      const timer = setTimeout(() => {
        syncSearch(findQuery, caseSensitive, activeMatchIndex, false);
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isRawMode, isFindOpen, findQuery, caseSensitive, activeMatchIndex, syncSearch]);

  const openFindBar = useCallback(
    (withReplace: boolean) => {
      let selected = '';
      if (isRawMode && rawEditorRef.current) {
        selected = rawEditorRef.current.getSelectedText();
      } else if (editorRef.current && !editorRef.current.isDestroyed) {
        const { from, to, empty } = editorRef.current.state.selection;
        if (!empty) {
          selected = editorRef.current.state.doc.textBetween(from, to, ' ');
        }
      }

      setIsFindOpen(true);
      setShowReplace(withReplace);
      setFindFocusTrigger((n) => n + 1);

      if (selected && !selected.includes('\n') && selected.length <= 120) {
        setFindQuery(selected);
        syncSearch(selected, caseSensitive, 0, true);
      } else if (findQuery) {
        syncSearch(findQuery, caseSensitive, activeMatchIndex, true);
      }
    },
    [isRawMode, findQuery, caseSensitive, activeMatchIndex, syncSearch]
  );

  const handleCloseFind = useCallback(() => {
    setIsFindOpen(false);
    syncSearch('', caseSensitive, 0, false);
    if (isRawMode) {
      rawEditorRef.current?.focus();
    } else {
      editorRef.current?.commands.focus();
    }
  }, [caseSensitive, isRawMode, syncSearch]);

  const handleFindQueryChange = useCallback(
    (nextQuery: string) => {
      setFindQuery(nextQuery);
      syncSearch(nextQuery, caseSensitive, 0, true);
    },
    [caseSensitive, syncSearch]
  );

  const handleToggleCaseSensitive = useCallback(() => {
    const nextCase = !caseSensitive;
    setCaseSensitive(nextCase);
    syncSearch(findQuery, nextCase, 0, true);
  }, [caseSensitive, findQuery, syncSearch]);

  const handleFindNext = useCallback(() => {
    if (!findQuery) return;
    syncSearch(findQuery, caseSensitive, activeMatchIndex + 1, true);
  }, [findQuery, caseSensitive, activeMatchIndex, syncSearch]);

  const handleFindPrev = useCallback(() => {
    if (!findQuery) return;
    syncSearch(findQuery, caseSensitive, activeMatchIndex - 1, true);
  }, [findQuery, caseSensitive, activeMatchIndex, syncSearch]);

  const handleReplaceCurrent = useCallback(() => {
    if (!findQuery) return;
    if (isRawMode) {
      if (rawEditorRef.current) {
        const res = rawEditorRef.current.replaceCurrent(replaceText);
        setMatchCount(res.total);
        setActiveMatchIndex(res.activeIndex);
        setMatchRatios(res.matchRatios);
      }
      return;
    }

    if (editorRef.current && !editorRef.current.isDestroyed) {
      const view = editorRef.current.view;
      const st = searchPluginKey.getState(view.state);
      if (!st || st.matches.length === 0) return;
      const m = st.matches[st.activeIndex];
      const tr = view.state.tr.insertText(replaceText, m.from, m.to);
      view.dispatch(tr);
      const after = searchPluginKey.getState(view.state);
      setMatchCount(after?.matches.length ?? 0);
      setActiveMatchIndex(after?.activeIndex ?? 0);
      if (after && after.matches.length > 0) {
        scrollActiveSearchMatchIntoView(editorRef.current);
      }
    }
  }, [findQuery, isRawMode, replaceText]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery) return;
    if (isRawMode) {
      if (rawEditorRef.current) {
        rawEditorRef.current.replaceAll(replaceText);
        setMatchCount(0);
        setActiveMatchIndex(0);
      }
      return;
    }

    if (editorRef.current && !editorRef.current.isDestroyed) {
      const view = editorRef.current.view;
      const st = searchPluginKey.getState(view.state);
      if (!st || st.matches.length === 0) return;
      const tr = view.state.tr;
      // Replace in reverse order so earlier offsets stay valid
      for (let i = st.matches.length - 1; i >= 0; i--) {
        const m = st.matches[i];
        tr.insertText(replaceText, m.from, m.to);
      }
      view.dispatch(tr);
      const after = searchPluginKey.getState(view.state);
      setMatchCount(after?.matches.length ?? 0);
      setActiveMatchIndex(after?.activeIndex ?? 0);
    }
  }, [findQuery, isRawMode, replaceText]);

  // Handle Ctrl+K, Ctrl+F (Find), and Ctrl+H (Find & Replace) — Ctrl+S is handled globally in App.tsx
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFindBar(false);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        openFindBar(true);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleOpenLinkModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleOpenLinkModal, openFindBar]);

  const handleRawValueChange = useCallback(
    (newText: string) => {
      setRawText(newText);
      const { frontmatter: newFm, rawPrefix: newRawPrefix } = parseFrontmatter(newText);
      setFrontmatter(newFm);
      frontmatterRef.current = newFm;
      rawPrefixRef.current = newRawPrefix;
      frontmatterDirtyRef.current = false;
      onContentChange(newText);
    },
    [onContentChange]
  );

  const handleFrontmatterEdit = (newFm: string) => {
    setFrontmatter(newFm);
    frontmatterRef.current = newFm;
    frontmatterDirtyRef.current = true;
    rawPrefixRef.current = null;
    const bodyMd = editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
    const fullDoc = applyFileFormat(combineFrontmatter(newFm, bodyMd, null, true), fileFormatRef.current);
    setRawText(fullDoc);
    onContentChange(fullDoc);
  };

  const toggleRawMode = useCallback(() => {
    if (isRawMode) {
      // Switching back to WYSIWYG
      const { frontmatter: parsedFm, body: parsedBody, rawPrefix: parsedPrefix } = parseFrontmatter(rawText);
      setFrontmatter(parsedFm);
      frontmatterRef.current = parsedFm;
      rawPrefixRef.current = parsedPrefix;
      if (editor) {
        editor.commands.setContent(preprocessMarkdown(parsedBody), { emitUpdate: false });
        if (!isDirtyRef.current) {
          baselineBodyRef.current = cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown());
        }
      }
      setIsRawMode(false);
    } else {
      // Switching to Raw Markdown: if clean, show exact untouched disk content verbatim
      if (!isDirtyRef.current) {
        setRawText(originalDiskContentRef.current);
      } else {
        const bodyMd = editor ? cleanMarkdownOutput((editor.storage as any).markdown.getMarkdown()) : '';
        const fullDoc = applyFileFormat(
          combineFrontmatter(
            frontmatterRef.current,
            bodyMd,
            rawPrefixRef.current,
            frontmatterDirtyRef.current
          ),
          fileFormatRef.current
        );
        setRawText(fullDoc);
      }
      setIsRawMode(true);
    }
  }, [isRawMode, editor, rawText]);

  if (!editor && !isRawMode) return null;

  const isWideToolbar = toolbarWidth >= 860;
  const isCompactToolbar = toolbarWidth < 620;

  return (
    <div className="flex flex-col h-full bg-workspace-bg">
      {/* Top Header & Toolbar — strictly single row, never wraps */}
      <div
        ref={toolbarRef}
        className="h-10 shrink-0 flex flex-nowrap items-center justify-between px-3 border-b border-workspace-border bg-workspace-surface/50 text-xs text-workspace-muted gap-2 select-none"
      >
        {/* Left: File info (truncates cleanly on narrow windows) */}
        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <span className="font-mono text-zinc-300 font-medium truncate" title={filePath}>
            {filePath}
          </span>
          {isDirty && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-400 font-medium shrink-0"
              title="Unsaved changes"
            >
              {isCompactToolbar ? '•' : 'Unsaved'}
            </span>
          )}
        </div>

        {/* Center: Formatting Toolbar (WYSIWYG Mode only, adapts smoothly via ResizeObserver) */}
        {!isRawMode && editor && (
          <div className="flex items-center gap-0.5 bg-workspace-bg/80 border border-workspace-border rounded-lg p-0.5 shrink-0">
            {!isCompactToolbar ? (
              <>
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
                  title="Strikethrough (Ctrl+Shift+X)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('strike') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>

                <div className="w-[1px] h-3.5 bg-workspace-border mx-0.5" />

                <button
                  onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                  title="Heading 1 (Ctrl+Alt+1)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('heading', { level: 1 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <Heading1 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  title="Heading 2 (Ctrl+Alt+2)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('heading', { level: 2 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                  title="Heading 3 (Ctrl+Alt+3)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('heading', { level: 3 }) ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <Heading3 className="w-3.5 h-3.5" />
                </button>

                <div className="w-[1px] h-3.5 bg-workspace-border mx-0.5" />

                <button
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  title="Bullet List (Ctrl+Shift+8)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('bulletList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  title="Numbered List (Ctrl+Shift+7)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('orderedList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => editor.chain().focus().toggleTaskList().run()}
                  title="Checklist (Ctrl+Shift+9)"
                  className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                    editor.isActive('taskList') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                </button>

                {isWideToolbar && (
                  <>
                    <div className="w-[1px] h-3.5 bg-workspace-border mx-0.5" />

                    <button
                      onClick={() => editor.chain().focus().toggleBlockquote().run()}
                      title="Quote (Ctrl+Shift+B)"
                      className={`p-1 rounded hover:bg-workspace-surface hover:text-white transition-colors ${
                        editor.isActive('blockquote') ? 'bg-workspace-surface text-blue-400' : 'text-zinc-400'
                      }`}
                    >
                      <Quote className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                      title="Code Block (Ctrl+Shift+E)"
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

                    <div className="w-[1px] h-3.5 bg-workspace-border mx-0.5" />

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
                  </>
                )}
              </>
            ) : null}

            {/* Overflow / Format Dropdown for Medium & Narrow Windows */}
            {!isWideToolbar && (
              <div ref={overflowMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsOverflowOpen((o) => !o)}
                  title={isCompactToolbar ? 'Formatting Options' : 'More Formatting Options'}
                  className={`flex items-center gap-1 px-1.5 py-1 rounded hover:bg-workspace-surface transition-colors ${
                    isOverflowOpen ? 'bg-workspace-surface text-blue-400' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {isCompactToolbar ? (
                    <>
                      <Type className="w-3.5 h-3.5" />
                      <ChevronDown className="w-3 h-3 text-zinc-400" />
                    </>
                  ) : (
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  )}
                </button>

                {isOverflowOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 bg-zinc-900 border border-zinc-700/90 rounded-lg shadow-2xl py-1 z-40 text-xs">
                    {isCompactToolbar && (
                      <>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          Text &amp; Headings
                        </div>
                        <div className="flex items-center gap-0.5 px-2 pb-1.5 border-b border-zinc-800">
                          <button
                            onClick={() => { editor.chain().focus().toggleBold().run(); setIsOverflowOpen(false); }}
                            title="Bold (Ctrl+B)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('bold') ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { editor.chain().focus().toggleItalic().run(); setIsOverflowOpen(false); }}
                            title="Italic (Ctrl+I)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('italic') ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { editor.chain().focus().toggleStrike().run(); setIsOverflowOpen(false); }}
                            title="Strikethrough (Ctrl+Shift+X)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('strike') ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Strikethrough className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { editor.chain().focus().toggleHeading({ level: 1 }).run(); setIsOverflowOpen(false); }}
                            title="Heading 1 (Ctrl+Alt+1)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('heading', { level: 1 }) ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Heading1 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { editor.chain().focus().toggleHeading({ level: 2 }).run(); setIsOverflowOpen(false); }}
                            title="Heading 2 (Ctrl+Alt+2)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('heading', { level: 2 }) ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Heading2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { editor.chain().focus().toggleHeading({ level: 3 }).run(); setIsOverflowOpen(false); }}
                            title="Heading 3 (Ctrl+Alt+3)"
                            className={`p-1.5 rounded hover:bg-zinc-800 ${editor.isActive('heading', { level: 3 }) ? 'text-blue-400 bg-zinc-800' : 'text-zinc-300'}`}
                          >
                            <Heading3 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          Lists
                        </div>
                        <button
                          onClick={() => { editor.chain().focus().toggleBulletList().run(); setIsOverflowOpen(false); }}
                          className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                        >
                          <span className="flex items-center gap-2">
                            <List className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Bullet List</span>
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500">Ctrl+Shift+8</span>
                        </button>
                        <button
                          onClick={() => { editor.chain().focus().toggleOrderedList().run(); setIsOverflowOpen(false); }}
                          className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                        >
                          <span className="flex items-center gap-2">
                            <ListOrdered className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Numbered List</span>
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500">Ctrl+Shift+7</span>
                        </button>
                        <button
                          onClick={() => { editor.chain().focus().toggleTaskList().run(); setIsOverflowOpen(false); }}
                          className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                        >
                          <span className="flex items-center gap-2">
                            <CheckSquare className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Checklist</span>
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500">Ctrl+Shift+9</span>
                        </button>
                        <div className="my-1 border-t border-zinc-800" />
                      </>
                    )}

                    <button
                      onClick={() => { editor.chain().focus().toggleBlockquote().run(); setIsOverflowOpen(false); }}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Quote className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Quote</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">Ctrl+Shift+B</span>
                    </button>
                    <button
                      onClick={() => { editor.chain().focus().toggleCodeBlock().run(); setIsOverflowOpen(false); }}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Code className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Code Block</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">Ctrl+Shift+E</span>
                    </button>
                    <button
                      onClick={() => {
                        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                        setIsOverflowOpen(false);
                      }}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <TableIcon className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Insert Table</span>
                    </button>
                    <button
                      onClick={() => { handleOpenLinkModal(); setIsOverflowOpen(false); }}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Link2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Insert Note Link</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">Ctrl+K</span>
                    </button>
                    <div className="my-1 border-t border-zinc-800" />
                    <button
                      onClick={() => { editor.chain().focus().undo().run(); setIsOverflowOpen(false); }}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Undo2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Undo</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">Ctrl+Z</span>
                    </button>
                    <button
                      onClick={() => { editor.chain().focus().redo().run(); setIsOverflowOpen(false); }}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <Redo2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Redo</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">Ctrl+Y</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Right: Actions & Mode Toggle (shrinks to icons on narrow windows) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Fold / Unfold All Chapters */}
          {(isRawMode || foldSummary.total > 0) && (
            <button
              onClick={() => {
                if (isRawMode) {
                  if (rawFoldedAll) {
                    rawEditorRef.current?.unfoldAll();
                    setRawFoldedAll(false);
                  } else {
                    rawEditorRef.current?.foldAll();
                    setRawFoldedAll(true);
                  }
                } else if (editor) {
                  if (foldSummary.folded > 0) {
                    unfoldAllHeadings(editor, foldStorageKey);
                  } else {
                    foldAllHeadings(editor, foldStorageKey);
                  }
                }
              }}
              title={
                (isRawMode ? rawFoldedAll : foldSummary.folded > 0)
                  ? 'Expand All Chapters'
                  : 'Collapse All Chapters'
              }
              className={`p-1.5 rounded transition-colors ${
                (isRawMode ? rawFoldedAll : foldSummary.folded > 0)
                  ? 'bg-blue-600/20 text-blue-400'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-workspace-border'
              }`}
            >
              {(isRawMode ? rawFoldedAll : foldSummary.folded > 0) ? (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {/* Find in File Trigger */}
          <button
            onClick={() => openFindBar(false)}
            title="Find in File (Ctrl+F) / Replace (Ctrl+H)"
            className={`p-1.5 rounded transition-colors ${
              isFindOpen
                ? 'bg-blue-600/20 text-blue-400'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-workspace-border'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Add Properties if none exist */}
          {frontmatter === null && (
            <button
              onClick={handleAddFrontmatter}
              title="Add YAML Properties / Frontmatter"
              className="flex items-center gap-1 px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 hover:text-blue-400 border border-zinc-700/60 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-blue-400 shrink-0" />
              {isWideToolbar && <span className="text-[11px] font-medium">+ Properties</span>}
            </button>
          )}

          {/* Save Button */}
          <button
            onClick={() => triggerSave()}
            title={autoSave ? 'Auto-Save is active (Ctrl+S to save immediately)' : 'Save file (Ctrl+S)'}
            className={`flex items-center gap-1 px-2 py-1 rounded transition-colors ${
              isDirty
                ? 'bg-blue-600 text-white hover:bg-blue-500'
                : 'hover:bg-workspace-border text-zinc-400'
            }`}
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            {isWideToolbar && <span>{isDirty ? 'Save' : 'Saved'}</span>}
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
            {isRawMode ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <FileCode2 className="w-3.5 h-3.5 shrink-0" />}
            {isWideToolbar && (
              <span className="font-mono text-[11px]">
                {isRawMode ? 'WYSIWYG' : 'Raw Markdown'}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area + Optional Right Outline Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-clip">
          <FindReplaceBar
            isOpen={isFindOpen}
            showReplace={showReplace}
            query={findQuery}
            replaceText={replaceText}
            caseSensitive={caseSensitive}
            matchCount={matchCount}
            activeMatchIndex={activeMatchIndex}
            focusTrigger={findFocusTrigger}
            onQueryChange={handleFindQueryChange}
            onReplaceTextChange={setReplaceText}
            onToggleReplace={() => setShowReplace((s) => !s)}
            onToggleCaseSensitive={handleToggleCaseSensitive}
            onNext={handleFindNext}
            onPrev={handleFindPrev}
            onReplaceCurrent={handleReplaceCurrent}
            onReplaceAll={handleReplaceAll}
            onClose={handleCloseFind}
          />
          <div
            ref={scrollContainerRef}
            data-editor-zoom-surface="true"
            onScroll={handleWysiwygScroll}
            className="flex-1 min-h-0 overflow-y-auto"
          >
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
                  onMentionStateChange={handleRawMentionStateChange}
                  onMentionKeyDown={handleMentionKeyDown}
                  onActiveLineChange={setRawActiveLine}
                  showLineNumbers={showLineNumbers}
                  wordWrap={wordWrap}
                  fontSize={fontSize}
                  filePath={filePath}
                  workspacePath={workspacePath}
                  onOpenFile={onOpenFile}
                  onOpenExternal={onOpenExternal}
                  canRevealInExplorer={canRevealInExplorer}
                  canRevealInFileManager={canRevealInFileManager}
                  onRevealInExplorer={onRevealInExplorer}
                  onRevealInFileManager={onRevealInFileManager}
                  canPinOrBookmark={canPinOrBookmark}
                  isPinned={isPinned}
                  isBookmarked={isBookmarked}
                  onTogglePinNote={onTogglePinNote}
                  onBookmarkNote={onBookmarkNote}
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
                <div
                  onContextMenu={handleEditorContextMenu}
                  onMouseMove={handleEditorMouseMove}
                  onMouseLeave={handleEditorMouseLeave}
                  onScroll={handleEditorMouseLeave}
                >
                  <EditorContent editor={editor} />
                </div>
              </div>
            )}
          </div>
        </div>

        {isFindOpen && matchRatios.length > 0 && (
          <SearchOverviewRuler
            matchRatios={matchRatios}
            activeMatchIndex={activeMatchIndex}
            onSelectMatch={(idx) => syncSearch(findQuery, caseSensitive, idx, true)}
          />
        )}

        {showOutline && (
          <>
            {onResizeOutline && onResetOutlineWidth && (
              <ResizeHandle
                side="right"
                onResize={onResizeOutline}
                onReset={onResetOutlineWidth}
              />
            )}
            <OutlineSidebar
              headings={outlineHeadings}
              activeHeadingId={activeHeadingId}
              onSelectHeading={handleSelectOutlineHeading}
              onClose={() => onCloseOutline?.()}
              width={outlineWidth}
            />
          </>
        )}
      </div>

      {linkTooltip && (
        <div
          style={{
            left: `${linkTooltip.x}px`,
            top: `${linkTooltip.y}px`,
            transform: linkTooltip.placeAbove ? 'translateY(-100%)' : 'none',
          }}
          className="fixed z-50 pointer-events-none max-w-[min(560px,calc(100vw-24px))] bg-zinc-900/95 border border-zinc-700/90 rounded-lg shadow-2xl px-2.5 py-2 backdrop-blur-sm animate-in fade-in duration-75"
        >
          {linkTooltip.person ? (
            <div className="space-y-1.5 min-w-[210px] max-w-[300px]">
              <div className="flex items-center gap-2">
                <span
                  style={{ backgroundColor: getDeterministicColor(linkTooltip.person.name) }}
                  className="w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                >
                  {getPersonInitials(linkTooltip.person.name)}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {linkTooltip.person.name}
                  </div>
                  {(linkTooltip.person.role || linkTooltip.person.org) && (
                    <div className="text-[10px] text-zinc-400 truncate">
                      {[linkTooltip.person.role, linkTooltip.person.org].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              </div>
              {linkTooltip.person.email && (
                <div className="text-[10px] font-mono text-zinc-400 truncate">
                  {linkTooltip.person.email}
                </div>
              )}
              <div className="flex items-center gap-2 text-[10px] text-zinc-300 pt-0.5">
                <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  {linkTooltip.person.mentionCount} mention{linkTooltip.person.mentionCount === 1 ? '' : 's'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border ${
                    linkTooltip.person.openTaskCount > 0
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}
                >
                  {linkTooltip.person.openTaskCount} open task{linkTooltip.person.openTaskCount === 1 ? '' : 's'}
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 pt-0.5 border-t border-zinc-800">
                {personClickBehavior === 'note'
                  ? 'Click to open note · Ctrl+Click to inspect'
                  : 'Click to inspect · Ctrl+Click to open note'}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              {linkTooltip.isExternal ? (
                <ExternalLink className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              )}
              <span className="font-mono text-[11px] text-zinc-200 break-all leading-snug">
                {linkTooltip.url}
              </span>
            </div>
          )}
        </div>
      )}

      <MentionPopover
        isOpen={Boolean(mentionState)}
        coords={mentionState?.coords ?? null}
        query={mentionState?.query ?? ''}
        items={mentionItems}
        selectedIndex={mentionSelectedIndex}
        onSelectIndexChange={setMentionSelectedIndex}
        onSelectItem={(item) => void handleSelectMentionItem(item)}
        onOpenFullCreatePerson={handleOpenFullCreateFromMention}
        onClose={() => {
          if (mentionStateRef.current) {
            dismissedMentionFromRef.current = mentionStateRef.current.from;
          }
          setMentionState(null);
        }}
      />

      {editorMenu && (
        <ContextMenu
          x={editorMenu.x}
          y={editorMenu.y}
          items={getEditorMenuItems()}
          onClose={() => setEditorMenu(null)}
        />
      )}

      <LinkNoteModal
        isOpen={isLinkModalOpen}
        onClose={handleCloseLinkModal}
        root={workspaceTree || null}
        workspacePath={workspacePath}
        currentFilePath={filePath}
        selectedText={linkSelectedText}
        onInsertLink={handleInsertLink}
      />
    </div>
  );
};
