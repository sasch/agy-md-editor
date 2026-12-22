export const MIN_EDITOR_FONT_SIZE = 10;
export const MAX_EDITOR_FONT_SIZE = 32;
export const DEFAULT_EDITOR_FONT_SIZE = 14;
export const EDITOR_FONT_SIZE_STEP = 1;
export const WHEEL_ZOOM_DELTA_THRESHOLD = 40;
export const WHEEL_ZOOM_RESET_MS = 250;

export type FontSizeKeyAction = 'increase' | 'decrease' | 'reset' | null;

/**
 * Normalizes any candidate font size value to a rounded integer clamped within [10, 32].
 * Falls back to the default (14 px) for non-finite, null, undefined, or non-numeric values.
 */
export function clampEditorFontSize(value: unknown): number {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return DEFAULT_EDITOR_FONT_SIZE;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_EDITOR_FONT_SIZE;
  }
  const rounded = Math.round(num);
  return Math.max(MIN_EDITOR_FONT_SIZE, Math.min(MAX_EDITOR_FONT_SIZE, rounded));
}

/**
 * Adjusts the current editor font size by a whole number of steps, clamping to [10, 32].
 */
export function stepEditorFontSize(current: number, deltaSteps: number): number {
  const base = clampEditorFontSize(current);
  return clampEditorFontSize(base + deltaSteps * EDITOR_FONT_SIZE_STEP);
}

/**
 * Maps a keyboard event to a font-size zoom action across US QWERTY, German QWERTZ, and Numpad layouts.
 * Matches e.key plus Numpad e.code rather than e.code === 'Equal' or 'BracketRight' to avoid layout collisions
 * (on QWERTZ, Equal is the dead key `´` and BracketRight is `+`, which on QWERTY conflicts with Ctrl+]).
 */
export function classifyFontSizeKeyEvent(
  e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key' | 'code'>
): FontSizeKeyAction {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return null;
  }
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
    return 'increase';
  }
  if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
    return 'decrease';
  }
  if (!e.shiftKey && (e.key === '0' || e.code === 'Numpad0')) {
    return 'reset';
  }
  return null;
}

/**
 * Converts WheelEvent deltaY into approximate pixel units across pixel (0), line (1), and page (2) delta modes.
 */
export function normalizeWheelDeltaY(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return deltaY * 40;
  if (deltaMode === 2) return deltaY * 120;
  return deltaY;
}

/**
 * Accumulates smooth wheel deltas and emits at most one zoom step per event (+1 zoom in, -1 zoom out).
 * Prevents notched wheel clicks (e.g. deltaY = ±120) from jumping multiple px at once, and resets
 * accumulated delta immediately when scrolling reverses direction.
 */
export function consumeWheelZoomDelta(
  accumulated: number,
  normalizedDeltaY: number,
  threshold = WHEEL_ZOOM_DELTA_THRESHOLD
): { steps: number; nextAccumulated: number } {
  if (normalizedDeltaY === 0) {
    return { steps: 0, nextAccumulated: accumulated };
  }
  const base =
    accumulated !== 0 && Math.sign(accumulated) !== Math.sign(normalizedDeltaY) ? 0 : accumulated;
  const total = base + normalizedDeltaY;
  if (Math.abs(total) < threshold) {
    return { steps: 0, nextAccumulated: total };
  }
  return {
    steps: total < 0 ? 1 : -1,
    nextAccumulated: 0,
  };
}
