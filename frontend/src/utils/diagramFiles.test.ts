import { describe, expect, it } from 'vitest';
import { FileNode } from '../types/workspace';
import {
  getDiagramDisplayName,
  getFileKind,
  isDiagramFile,
  resolveDiagramEmbedTarget,
} from './diagramFiles';

const sampleTree: FileNode = {
  name: 'vault',
  path: '',
  isDir: true,
  children: [
    {
      name: 'diagrams',
      path: 'diagrams',
      isDir: true,
      children: [
        { name: 'arch.mmd', path: 'diagrams/arch.mmd', isDir: false },
        { name: '100%_flow.mmd', path: 'diagrams/100%_flow.mmd', isDir: false },
        { name: 'sketch.excalidraw.md', path: 'diagrams/sketch.excalidraw.md', isDir: false },
      ],
    },
    { name: 'notes.md', path: 'notes.md', isDir: false },
  ],
};

describe('diagramFiles utilities', () => {
  it('classifies markdown, mermaid, excalidraw, and plain text files', () => {
    expect(getFileKind('a.md')).toBe('markdown');
    expect(getFileKind('a.mmd')).toBe('mermaid');
    expect(getFileKind('a.excalidraw')).toBe('excalidraw');
    expect(getFileKind('a.excalidraw.md')).toBe('excalidraw');
    expect(getFileKind('a.txt')).toBe('text');
    expect(isDiagramFile('a.excalidraw.md')).toBe(true);
    expect(getDiagramDisplayName('diagrams/sketch.excalidraw.md')).toBe('sketch');
  });

  it('resolves relative, wikilink, basename, and percent-containing targets safely', () => {
    expect(resolveDiagramEmbedTarget(sampleTree, 'notes.md', 'diagrams/arch.mmd')).toBe('diagrams/arch.mmd');
    expect(resolveDiagramEmbedTarget(sampleTree, 'notes.md', 'arch|600')).toBe('diagrams/arch.mmd');
    expect(resolveDiagramEmbedTarget(sampleTree, 'notes.md', 'sketch')).toBe('diagrams/sketch.excalidraw.md');
    expect(resolveDiagramEmbedTarget(sampleTree, 'notes.md', 'diagrams/100%25_flow.mmd')).toBe(
      'diagrams/100%_flow.mmd'
    );
    expect(resolveDiagramEmbedTarget(sampleTree, 'notes.md', 'diagrams/100%_flow.mmd')).toBe(
      'diagrams/100%_flow.mmd'
    );
  });
});
