import React, { useEffect, useState } from 'react';
import { Bookmark, Check, FileText, Folder, Plus, X } from 'lucide-react';
import { BookmarkGroup, BookmarksData } from '../../types/bookmarks';
import { BOOKMARK_GROUP_COLORS, getGroupsForPath } from '../../utils/bookmarksUtils';

interface BookmarkItemModalProps {
  isOpen: boolean;
  target: { path: string; isDir: boolean } | null;
  bookmarks: BookmarksData;
  onClose: () => void;
  onSave: (targetGroupIds: string[], customLabel: string) => void;
  onCreateGroup: (name: string, color: string) => BookmarkGroup;
}

export const BookmarkItemModal: React.FC<BookmarkItemModalProps> = ({
  isOpen,
  target,
  bookmarks,
  onClose,
  onSave,
  onCreateGroup,
}) => {
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [customLabel, setCustomLabel] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState<string>(BOOKMARK_GROUP_COLORS[0]);

  useEffect(() => {
    if (!isOpen || !target) return;
    const memberGroups = getGroupsForPath(bookmarks, target.path);
    setSelectedGroupIds(new Set(memberGroups.map((g) => g.id)));
    const existingWithLabel = memberGroups
      .map((g) => g.items.find((item) => item.path === target.path)?.label || '')
      .find((lbl) => lbl.trim().length > 0);
    setCustomLabel(existingWithLabel || '');
    setNewGroupName('');
    setNewGroupColor(BOOKMARK_GROUP_COLORS[bookmarks.groups.length % BOOKMARK_GROUP_COLORS.length]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, target?.path]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !target) return null;

  const baseName = target.path.split('/').pop() || target.path;

  const toggleGroup = (groupId: string) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const handleAddGroup = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    const created = onCreateGroup(trimmed, newGroupColor);
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      next.add(created.id);
      return next;
    });
    setNewGroupName('');
    setNewGroupColor(BOOKMARK_GROUP_COLORS[(bookmarks.groups.length + 1) % BOOKMARK_GROUP_COLORS.length]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(Array.from(selectedGroupIds), customLabel);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-workspace-surface border border-workspace-border rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-workspace-border">
          <div className="flex items-center gap-2 min-w-0">
            <Bookmark className="w-4 h-4 text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-workspace-text truncate">
              {target.isDir ? 'Bookmark Folder' : 'Bookmark Note'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-workspace-border/50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-zinc-900/70 border border-workspace-border">
            {target.isDir ? (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-blue-400 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-zinc-200 truncate">{baseName}</div>
              <div className="text-[11px] text-zinc-500 font-mono truncate">{target.path}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Custom Label (Optional)
            </label>
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder={baseName}
              className="w-full bg-zinc-900 border border-workspace-border rounded-lg px-3 py-1.5 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Bookmark Groups
            </div>

            {bookmarks.groups.length > 0 ? (
              <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                {bookmarks.groups.map((group) => {
                  const checked = selectedGroupIds.has(group.id);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors text-left ${
                        checked
                          ? 'bg-blue-500/15 border-blue-500/40 text-blue-100'
                          : 'bg-zinc-900/50 border-workspace-border text-zinc-300 hover:bg-zinc-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-blue-500 border-blue-500 text-white'
                              : 'border-zinc-600 bg-transparent'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: group.color || BOOKMARK_GROUP_COLORS[0] }}
                        />
                        <span className="truncate font-medium">{group.name}</span>
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                        {group.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-zinc-500 px-3 py-3 rounded-lg border border-dashed border-workspace-border text-center">
                No bookmark groups yet. Create one below.
              </div>
            )}

            <div className="pt-2 border-t border-workspace-border space-y-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAddGroup();
                    }
                  }}
                  placeholder="New group name..."
                  className="flex-1 min-w-0 bg-zinc-900 border border-workspace-border rounded-lg px-2.5 py-1.5 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleAddGroup}
                  disabled={!newGroupName.trim()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none text-xs text-zinc-200 border border-zinc-700 transition-colors shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {BOOKMARK_GROUP_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setNewGroupColor(color)}
                    title={color}
                    className={`w-4 h-4 rounded-full transition-transform ${
                      newGroupColor === color
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-workspace-border">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
