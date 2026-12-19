import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { CalendarWeekStart } from '../../types/calendar';
import {
  buildMonthGrid,
  getWeekdayLabels,
  parseDateKey,
} from '../../utils/calendarTemplates';
import { addDaysToISODate } from '../../utils/tasksUtils';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const POPOVER_WIDTH = 236;
const ESTIMATED_HEIGHT = 292;
const VIEWPORT_MARGIN = 8;

interface DueDatePickerPopoverProps {
  anchorEl: HTMLElement | null;
  currentDueDate: string;
  todayStr: string;
  weekStartsOn: CalendarWeekStart;
  onSelectDate: (dueDate: string) => void;
  onClose: () => void;
}

export const DueDatePickerPopover: React.FC<DueDatePickerPopoverProps> = ({
  anchorEl,
  currentDueDate,
  todayStr,
  weekStartsOn,
  onSelectDate,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const initialFocusDate = useMemo(
    () => parseDateKey(currentDueDate || todayStr),
    [currentDueDate, todayStr]
  );

  const [viewYear, setViewYear] = useState(initialFocusDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialFocusDate.getMonth());
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });

  // Reset viewed month whenever the target task or current date changes
  useEffect(() => {
    const dt = parseDateKey(currentDueDate || todayStr);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }, [anchorEl, currentDueDate, todayStr]);

  const computePosition = () => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const popRect = popoverRef.current?.getBoundingClientRect();
    const width = popRect?.width || POPOVER_WIDTH;
    const height = popRect?.height || ESTIMATED_HEIGHT;

    let left = rect.left;
    if (left + width > window.innerWidth - VIEWPORT_MARGIN) {
      left = rect.right - width;
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - width - VIEWPORT_MARGIN));

    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
      const above = rect.top - height - 6;
      if (above >= VIEWPORT_MARGIN) {
        top = above;
      } else {
        top = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
      }
    }

    setCoords({ top, left });
  };

  useLayoutEffect(() => {
    if (!anchorEl) return;
    computePosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorEl, viewYear, viewMonth, currentDueDate]);

  useEffect(() => {
    if (!anchorEl) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    const handleViewportChange = () => {
      computePosition();
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleViewportChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorEl, onClose]);

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, weekStartsOn),
    [viewYear, viewMonth, weekStartsOn]
  );

  const weekdayLabels = useMemo(() => getWeekdayLabels(weekStartsOn), [weekStartsOn]);

  if (!anchorEl) return null;

  const tomorrowStr = addDaysToISODate(todayStr, 1);
  const nextWeekStr = addDaysToISODate(todayStr, 7);

  const navigateMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handlePick = (dateKey: string) => {
    onSelectDate(dateKey);
    onClose();
  };

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Choose task due date"
      style={{ top: coords.top, left: coords.left, width: POPOVER_WIDTH }}
      className="fixed z-[120] rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl p-2.5 text-xs text-zinc-200 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Quick Presets */}
      <div className="grid grid-cols-3 gap-1 mb-2">
        <button
          type="button"
          onClick={() => handlePick(todayStr)}
          title={`Set due date to Today (${todayStr})`}
          className={`px-1.5 py-1 rounded-md text-[10px] font-medium border transition-colors ${
            currentDueDate === todayStr
              ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
              : 'bg-zinc-800/80 text-zinc-300 border-zinc-700/80 hover:bg-zinc-700 hover:text-white'
          }`}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => handlePick(tomorrowStr)}
          title={`Set due date to Tomorrow (${tomorrowStr})`}
          className={`px-1.5 py-1 rounded-md text-[10px] font-medium border transition-colors ${
            currentDueDate === tomorrowStr
              ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
              : 'bg-zinc-800/80 text-zinc-300 border-zinc-700/80 hover:bg-zinc-700 hover:text-white'
          }`}
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => handlePick(nextWeekStr)}
          title={`Set due date to +7 days (${nextWeekStr})`}
          className={`px-1.5 py-1 rounded-md text-[10px] font-medium border transition-colors ${
            currentDueDate === nextWeekStr
              ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
              : 'bg-zinc-800/80 text-zinc-300 border-zinc-700/80 hover:bg-zinc-700 hover:text-white'
          }`}
        >
          Next Week
        </button>
      </div>

      {/* Month Navigation */}
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-semibold text-zinc-100">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => navigateMonth(-1)}
            title="Previous Month"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigateMonth(1)}
            title="Next Month"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-0.5 text-center mb-0.5">
        {weekdayLabels.map((lbl) => (
          <div key={lbl} className="text-[9px] font-medium text-zinc-500 py-0.5">
            {lbl}
          </div>
        ))}
      </div>

      {/* Mini Month Grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {monthCells.map((cell) => {
          const isSelected = Boolean(currentDueDate) && cell.dateKey === currentDueDate;
          const isToday = cell.dateKey === todayStr;
          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => handlePick(cell.dateKey)}
              className={`h-6 rounded text-[11px] flex items-center justify-center transition-colors ${
                isSelected
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : isToday
                  ? 'bg-blue-500/15 text-blue-300 font-semibold ring-1 ring-inset ring-blue-500/45 hover:bg-blue-500/25'
                  : cell.inCurrentMonth
                  ? 'text-zinc-200 hover:bg-zinc-800'
                  : 'text-zinc-600 hover:bg-zinc-800/50'
              }`}
            >
              {cell.dayOfMonth}
            </button>
          );
        })}
      </div>

      {/* Footer: Current Date + Clear */}
      <div className="mt-2 pt-2 border-t border-zinc-800 flex items-center justify-between gap-2 text-[10px]">
        <span className="flex items-center gap-1 text-zinc-400 font-mono truncate">
          <Calendar className="w-3 h-3 text-zinc-500 shrink-0" />
          <span>{currentDueDate || 'No due date'}</span>
        </span>
        {currentDueDate && (
          <button
            type="button"
            onClick={() => handlePick('')}
            title="Remove due date from this task"
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 transition-colors shrink-0"
          >
            <X className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>
    </div>,
    document.body
  );
};
