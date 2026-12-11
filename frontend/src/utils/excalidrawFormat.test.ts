import { describe, expect, it, vi } from 'vitest';

vi.mock('@excalidraw/excalidraw', () => ({
  exportToSvg: vi.fn(),
  exportToBlob: vi.fn(),
}));

import {
  computeExcalidrawSceneSignature,
  parseExcalidrawContent,
  serializeExcalidrawDocument,
} from './excalidrawFormat';
import { createStarterExcalidrawJson, createStarterObsidianExcalidrawMd } from './diagramFiles';

describe('excalidrawFormat utilities', () => {
  it('round-trips standard .excalidraw JSON documents cleanly', () => {
    const raw = createStarterExcalidrawJson();
    const parsed = parseExcalidrawContent(raw, 'sketch.excalidraw');
    expect(parsed.format).toBe('json');
    expect(parsed.elements).toEqual([]);

    const elements = [{ id: 'rect1', type: 'rectangle', version: 1, versionNonce: 10, updated: 100 }];
    const serialized = serializeExcalidrawDocument(parsed, elements, parsed.appState, {});
    const reparsed = parseExcalidrawContent(serialized, 'sketch.excalidraw');
    expect(reparsed.elements).toHaveLength(1);
    expect(reparsed.elements[0].id).toBe('rect1');
  });

  it('round-trips Obsidian .excalidraw.md preserving frontmatter and syncing Text Elements', () => {
    const raw = createStarterObsidianExcalidrawMd();
    const parsed = parseExcalidrawContent(raw, 'board.excalidraw.md');
    expect(parsed.format).toBe('obsidian-json');

    const elements = [
      { id: 'txt1', type: 'text', text: 'Hello World', originalText: 'Hello World', version: 1 },
      { id: 'del1', type: 'text', text: 'Deleted', isDeleted: true, version: 2 },
    ];
    const serialized = serializeExcalidrawDocument(parsed, elements, parsed.appState, {});
    expect(serialized).toContain('excalidraw-plugin: parsed');
    expect(serialized).toContain('Hello World ^txt1');
    expect(serialized).not.toContain('Deleted');
  });

  it('ignores ephemeral viewport fields in scene signature', () => {
    const els = [{ id: 'a', version: 2, versionNonce: 5, updated: 99 }];
    const sig1 = computeExcalidrawSceneSignature(els, { viewBackgroundColor: '#fff', scrollX: 0 }, {});
    const sig2 = computeExcalidrawSceneSignature(els, { viewBackgroundColor: '#fff', scrollX: 500 }, {});
    expect(sig1).toBe(sig2);
  });
});
