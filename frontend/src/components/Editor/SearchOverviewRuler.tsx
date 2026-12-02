import React from 'react';

interface SearchOverviewRulerProps {
  matchRatios: number[];
  activeMatchIndex: number;
  onSelectMatch: (index: number) => void;
}

/**
 * VS Code / Chrome-style vertical overview ruler along the right edge of the editor,
 * displaying proportional tick markers for every in-file search match.
 */
export const SearchOverviewRuler: React.FC<SearchOverviewRulerProps> = ({
  matchRatios,
  activeMatchIndex,
  onSelectMatch,
}) => {
  if (matchRatios.length === 0) return null;

  return (
    <div
      title={`${matchRatios.length} search ${matchRatios.length === 1 ? 'match' : 'matches'} — click a marker to jump`}
      className="w-3.5 bg-zinc-950/70 border-l border-workspace-border/70 relative shrink-0 select-none"
    >
      {matchRatios.map((ratio, idx) => {
        const isActive = idx === activeMatchIndex;
        const pct = Math.max(0.5, Math.min(99.2, ratio * 100));

        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectMatch(idx)}
            title={`Match ${idx + 1} of ${matchRatios.length}`}
            style={{ top: `${pct}%` }}
            className={`absolute left-0.5 right-0.5 -translate-y-1/2 rounded-[1px] transition-colors cursor-pointer ${
              isActive
                ? 'h-[4px] bg-orange-500 z-20 shadow-sm shadow-orange-500/60'
                : 'h-[3px] bg-amber-400/80 hover:bg-amber-300 z-10'
            }`}
          />
        );
      })}
    </div>
  );
};
