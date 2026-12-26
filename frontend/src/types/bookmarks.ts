export interface PinnedNote {
  path: string;
  label?: string;
  pinnedAt?: string;
}

export interface BookmarkItem {
  path: string;
  isDir: boolean;
  label?: string;
}

export interface BookmarkGroup {
  id: string;
  name: string;
  color?: string;
  items: BookmarkItem[];
}

export interface BookmarksData {
  version: number;
  pinned: PinnedNote[];
  groups: BookmarkGroup[];
}
