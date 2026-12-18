import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Network,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FileText,
  User,
  CheckSquare,
  Link2,
} from 'lucide-react';
import { GraphEdge, PeopleIndex } from '../../types/people';
import {
  PositionedGraphNode,
  computeForceGraphLayout,
  getDeterministicColor,
  getPersonInitials,
} from '../../utils/peopleUtils';

type ColorMode = 'org' | 'tag' | 'person';

interface PeopleGraphModalProps {
  isOpen: boolean;
  peopleIndex: PeopleIndex | null;
  focusPersonPath?: string | null;
  onClose: () => void;
  onInspectPerson: (personPath: string) => void;
  onOpenFile: (path: string) => void;
}

const CANVAS_W = 960;
const CANVAS_H = 620;

export const PeopleGraphModal: React.FC<PeopleGraphModalProps> = ({
  isOpen,
  peopleIndex,
  focusPersonPath = null,
  onClose,
  onInspectPerson,
  onOpenFile,
}) => {
  const [search, setSearch] = useState('');
  const [colorMode, setColorMode] = useState<ColorMode>('org');
  const [minWeight, setMinWeight] = useState(1);
  const [hideIsolated, setHideIsolated] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeKey, setSelectedEdgeKey] = useState<string | null>(null);
  const [dragOverrides, setDragOverrides] = useState<Record<string, { x: number; y: number }>>({});

  const svgRef = useRef<SVGSVGElement>(null);
  const dragStateRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { kind: 'node'; nodeId: string; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedNodeId(focusPersonPath || null);
    setSelectedEdgeKey(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [isOpen, focusPersonPath]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const rawNodes = peopleIndex?.nodes ?? [];
  const rawEdges = peopleIndex?.edges ?? [];

  const filteredEdges = useMemo(
    () => rawEdges.filter((e) => e.weight >= minWeight),
    [rawEdges, minWeight]
  );

  const connectedIds = useMemo(() => {
    const s = new Set<string>();
    for (const e of filteredEdges) {
      s.add(e.source);
      s.add(e.target);
    }
    return s;
  }, [filteredEdges]);

  const visibleNodes = useMemo(() => {
    if (!hideIsolated) return rawNodes;
    return rawNodes.filter((n) => connectedIds.has(n.id));
  }, [rawNodes, hideIsolated, connectedIds]);

  const baseLayout = useMemo(
    () => computeForceGraphLayout(visibleNodes, filteredEdges, CANVAS_W, CANVAS_H),
    [visibleNodes, filteredEdges]
  );

  const positionedNodes: PositionedGraphNode[] = useMemo(
    () =>
      baseLayout.map((n) => {
        const ov = dragOverrides[n.id];
        return ov ? { ...n, x: ov.x, y: ov.y } : n;
      }),
    [baseLayout, dragOverrides]
  );

  const nodeById = useMemo(() => {
    const m = new Map<string, PositionedGraphNode>();
    for (const n of positionedNodes) m.set(n.id, n);
    return m;
  }, [positionedNodes]);

  const matchingSearchIds = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return null;
    const set = new Set<string>();
    for (const n of positionedNodes) {
      if (
        n.name.toLowerCase().includes(q) ||
        n.role.toLowerCase().includes(q) ||
        n.org.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        set.add(n.id);
      }
    }
    return set;
  }, [search, positionedNodes]);

  const activeFocusId = hoveredNodeId || selectedNodeId;

  const focusNeighbors = useMemo(() => {
    if (!activeFocusId) return null;
    const set = new Set<string>([activeFocusId]);
    for (const e of filteredEdges) {
      if (e.source === activeFocusId) set.add(e.target);
      if (e.target === activeFocusId) set.add(e.source);
    }
    return set;
  }, [activeFocusId, filteredEdges]);

  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;

  const selectedEdge: GraphEdge | null = useMemo(() => {
    if (!selectedEdgeKey) return null;
    return (
      filteredEdges.find((e) => `${e.source}::${e.target}` === selectedEdgeKey) || null
    );
  }, [selectedEdgeKey, filteredEdges]);

  const selectedNodeEdges = useMemo(() => {
    if (!selectedNode) return [];
    return filteredEdges.filter(
      (e) => e.source === selectedNode.id || e.target === selectedNode.id
    );
  }, [selectedNode, filteredEdges]);

  if (!isOpen) return null;

  const getNodeColor = (n: PositionedGraphNode) => {
    if (colorMode === 'org' && n.org) return getDeterministicColor(n.org);
    if (colorMode === 'tag' && n.tags.length > 0) return getDeterministicColor(n.tags[0]);
    return getDeterministicColor(n.name);
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-graph-node="true"]')) return;
    if ((e.target as Element).closest('[data-graph-edge="true"]')) return;
    dragStateRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: PositionedGraphNode) => {
    e.stopPropagation();
    dragStateRef.current = {
      kind: 'node',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / Math.max(1, rect.width);
    const scaleY = CANVAS_H / Math.max(1, rect.height);

    if (drag.kind === 'pan') {
      const dx = (e.clientX - drag.startX) * scaleX;
      const dy = (e.clientY - drag.startY) * scaleY;
      setPan({ x: drag.origPanX + dx, y: drag.origPanY + dy });
    } else if (drag.kind === 'node') {
      const dx = ((e.clientX - drag.startX) * scaleX) / zoom;
      const dy = ((e.clientY - drag.startY) * scaleY) / zoom;
      setDragOverrides((prev) => ({
        ...prev,
        [drag.nodeId]: { x: drag.origX + dx, y: drag.origY + dy },
      }));
    }
  };

  const handleSvgMouseUp = () => {
    dragStateRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.4, Math.min(3.2, Number((z * delta).toFixed(3)))));
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDragOverrides({});
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 select-none animate-in fade-in duration-100"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[86vh] bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-800 bg-zinc-950/70 shrink-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
            <Network className="w-4 h-4 text-indigo-400" />
            <span>People Relationship Graph</span>
            <span className="text-[10px] font-mono text-zinc-400 bg-zinc-800 px-1.5 py-0.5 rounded">
              {visibleNodes.length} people · {filteredEdges.length} links
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Search */}
            <div className="relative">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Highlight person, org, tag..."
                className="w-44 bg-zinc-900 border border-zinc-700 rounded-lg pl-7 pr-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-indigo-500"
              />
              <Search className="w-3 h-3 text-zinc-500 absolute left-2 top-1.5" />
            </div>

            {/* Color By */}
            <select
              value={colorMode}
              onChange={(e) => setColorMode(e.target.value as ColorMode)}
              className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-indigo-500"
            >
              <option value="org">Color: Org</option>
              <option value="tag">Color: Tag</option>
              <option value="person">Color: Person</option>
            </select>

            {/* Min Weight */}
            <select
              value={minWeight}
              onChange={(e) => setMinWeight(Number(e.target.value))}
              className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-indigo-500"
            >
              <option value={1}>1+ shared notes</option>
              <option value={2}>2+ shared notes</option>
              <option value={3}>3+ shared notes</option>
            </select>

            {/* Hide Isolated */}
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={hideIsolated}
                onChange={(e) => setHideIsolated(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-800 accent-indigo-500"
              />
              <span>Connected only</span>
            </label>

            {/* Zoom Controls */}
            <div className="flex items-center gap-0.5 bg-zinc-900 border border-zinc-700 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.4, Number((z * 0.85).toFixed(2))))}
                title="Zoom Out"
                className="p-1 text-zinc-400 hover:text-zinc-100 rounded hover:bg-zinc-800"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title="Reset Layout & Zoom"
                className="p-1 text-zinc-400 hover:text-zinc-100 rounded hover:bg-zinc-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3.2, Number((z * 1.18).toFixed(2))))}
                title="Zoom In"
                className="p-1 text-zinc-400 hover:text-zinc-100 rounded hover:bg-zinc-800"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas + Side Detail Drawer */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 relative bg-zinc-950 overflow-hidden">
            {visibleNodes.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-2">
                <Network className="w-10 h-10 text-zinc-700" />
                <div className="text-sm font-medium text-zinc-300">No people to display</div>
                <p className="text-xs text-zinc-500 max-w-sm">
                  Create people profiles and mention them together in notes to build your
                  relationship map.
                </p>
              </div>
            ) : (
              <svg
                ref={svgRef}
                viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                className="w-full h-full cursor-grab active:cursor-grabbing"
                onMouseDown={handleSvgMouseDown}
                onMouseMove={handleSvgMouseMove}
                onMouseUp={handleSvgMouseUp}
                onMouseLeave={handleSvgMouseUp}
                onWheel={handleWheel}
              >
                <g
                  transform={`translate(${CANVAS_W / 2 + pan.x}, ${
                    CANVAS_H / 2 + pan.y
                  }) scale(${zoom}) translate(${-CANVAS_W / 2}, ${-CANVAS_H / 2})`}
                >
                  {/* Edges */}
                  {filteredEdges.map((edge) => {
                    const a = nodeById.get(edge.source);
                    const b = nodeById.get(edge.target);
                    if (!a || !b) return null;

                    const key = `${edge.source}::${edge.target}`;
                    const isSelected = selectedEdgeKey === key;
                    const touchesFocus =
                      !activeFocusId ||
                      edge.source === activeFocusId ||
                      edge.target === activeFocusId;
                    const dimmed = Boolean(activeFocusId && !touchesFocus && !isSelected);
                    const strokeW = Math.min(6, 1.4 + Math.log2(edge.weight + 1) * 1.4);

                    const midX = (a.x + b.x) / 2;
                    const midY = (a.y + b.y) / 2;

                    return (
                      <g
                        key={key}
                        data-graph-edge="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEdgeKey(key);
                          setSelectedNodeId(null);
                        }}
                        className="cursor-pointer"
                      >
                        {/* Invisible wider hit target */}
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke="transparent"
                          strokeWidth={14}
                        />
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={
                            isSelected
                              ? '#34d399'
                              : touchesFocus && activeFocusId
                              ? '#818cf8'
                              : '#52525b'
                          }
                          strokeWidth={isSelected ? strokeW + 1.5 : strokeW}
                          strokeOpacity={dimmed ? 0.14 : isSelected ? 0.95 : 0.65}
                        />
                        {(isSelected || (activeFocusId && touchesFocus) || edge.weight >= 2) &&
                          !dimmed && (
                            <g transform={`translate(${midX}, ${midY})`}>
                              <circle
                                r={9}
                                fill="#18181b"
                                stroke={isSelected ? '#34d399' : '#52525b'}
                                strokeWidth={1}
                              />
                              <text
                                textAnchor="middle"
                                dy="0.35em"
                                fill={isSelected ? '#6ee7b7' : '#d4d4d8'}
                                fontSize="9"
                                fontFamily="monospace"
                              >
                                {edge.weight}
                              </text>
                            </g>
                          )}
                      </g>
                    );
                  })}

                  {/* Nodes */}
                  {positionedNodes.map((node) => {
                    const isSelected = selectedNodeId === node.id;
                    const isHovered = hoveredNodeId === node.id;
                    const isNeighbor = !focusNeighbors || focusNeighbors.has(node.id);
                    const matchesSearch =
                      !matchingSearchIds || matchingSearchIds.has(node.id);
                    const dimmed = (!isNeighbor && !isSelected) || !matchesSearch;
                    const color = getNodeColor(node);

                    return (
                      <g
                        key={node.id}
                        data-graph-node="true"
                        transform={`translate(${node.x}, ${node.y})`}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onMouseDown={(e) => handleNodeMouseDown(e, node)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id);
                          setSelectedEdgeKey(null);
                        }}
                        style={{ opacity: dimmed ? 0.2 : 1 }}
                        className="cursor-pointer transition-opacity duration-150"
                      >
                        {(isSelected || isHovered) && (
                          <circle
                            r={node.radius + 5}
                            fill="none"
                            stroke={isSelected ? '#a5b4fc' : '#e4e4e7'}
                            strokeWidth={2}
                            strokeOpacity={0.85}
                          />
                        )}
                        <circle
                          r={node.radius}
                          fill={color}
                          stroke="#18181b"
                          strokeWidth={2}
                        />
                        <text
                          textAnchor="middle"
                          dy="0.35em"
                          fill="#ffffff"
                          fontSize={node.radius > 20 ? 11 : 9.5}
                          fontWeight="700"
                          pointerEvents="none"
                        >
                          {getPersonInitials(node.name)}
                        </text>
                        {node.openTaskCount > 0 && (
                          <circle
                            cx={node.radius * 0.72}
                            cy={-node.radius * 0.72}
                            r={5}
                            fill="#f59e0b"
                            stroke="#18181b"
                            strokeWidth={1.5}
                          />
                        )}
                        <text
                          y={node.radius + 14}
                          textAnchor="middle"
                          fill={isSelected || isHovered ? '#ffffff' : '#d4d4d8'}
                          fontSize="11"
                          fontWeight={isSelected ? '600' : '500'}
                          pointerEvents="none"
                        >
                          {node.name}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            )}

            {/* Subtle legend */}
            <div className="absolute bottom-3 left-3 px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800 text-[10px] text-zinc-400 flex items-center gap-3 pointer-events-none">
              <span>Drag node to move · Drag canvas to pan · Scroll to zoom</span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                Has open tasks
              </span>
            </div>
          </div>

          {/* Right Selection Drawer */}
          {(selectedNode || selectedEdge) && (
            <div className="w-72 border-l border-zinc-800 bg-zinc-900 flex flex-col shrink-0 overflow-hidden">
              {selectedNode && (
                <>
                  <div className="p-3.5 border-b border-zinc-800 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          style={{ backgroundColor: getNodeColor(selectedNode) }}
                          className="w-8 h-8 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                        >
                          {getPersonInitials(selectedNode.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">
                            {selectedNode.name}
                          </div>
                          {(selectedNode.role || selectedNode.org) && (
                            <div className="text-[10px] text-zinc-400 truncate">
                              {[selectedNode.role, selectedNode.org].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(null)}
                        className="p-0.5 text-zinc-500 hover:text-zinc-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        {selectedNode.mentionCount} mentions
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <CheckSquare className="w-2.5 h-2.5" />
                        {selectedNode.openTaskCount} open
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onInspectPerson(selectedNode.id);
                          onClose();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors"
                      >
                        <User className="w-3 h-3" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenFile(selectedNode.id);
                          onClose();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
                      >
                        <FileText className="w-3 h-3 text-sky-400" />
                        <span>Open Note</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Connected People ({selectedNodeEdges.length})
                    </div>
                    {selectedNodeEdges.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">
                        No co-mentions with other people yet.
                      </p>
                    ) : (
                      selectedNodeEdges.map((edge) => {
                        const otherId =
                          edge.source === selectedNode.id ? edge.target : edge.source;
                        const other = nodeById.get(otherId);
                        if (!other) return null;
                        const edgeKey = `${edge.source}::${edge.target}`;
                        return (
                          <div
                            key={edgeKey}
                            onClick={() => {
                              setSelectedEdgeKey(edgeKey);
                              setSelectedNodeId(null);
                            }}
                            className="flex items-center justify-between gap-2 p-2 rounded-lg bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700/60 cursor-pointer"
                          >
                            <span className="text-xs text-zinc-200 truncate">{other.name}</span>
                            <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                              {edge.weight} {edge.weight === 1 ? 'note' : 'notes'}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}

              {selectedEdge && (
                <>
                  <div className="p-3.5 border-b border-zinc-800 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Shared Context</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedEdgeKey(null)}
                        className="p-0.5 text-zinc-500 hover:text-zinc-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs text-zinc-100 font-medium leading-snug">
                      {nodeById.get(selectedEdge.source)?.name || selectedEdge.source}
                      <span className="text-zinc-500 mx-1.5">&harr;</span>
                      {nodeById.get(selectedEdge.target)?.name || selectedEdge.target}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Combined across {selectedEdge.weight}{' '}
                      {selectedEdge.weight === 1 ? 'note' : 'notes'}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Connecting Notes
                    </div>
                    {selectedEdge.sharedNotes.map((notePath) => (
                      <div
                        key={notePath}
                        onClick={() => {
                          onOpenFile(notePath);
                          onClose();
                        }}
                        className="flex items-center gap-2 p-2 rounded-lg bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700/60 cursor-pointer text-xs text-sky-300 hover:text-sky-200"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{notePath}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
