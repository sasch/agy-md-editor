import { describe, it, expect } from 'vitest';
import {
  MIN_EDITOR_FONT_SIZE,
  MAX_EDITOR_FONT_SIZE,
  DEFAULT_EDITOR_FONT_SIZE,
  WHEEL_ZOOM_DELTA_THRESHOLD,
  clampEditorFontSize,
  stepEditorFontSize,
  classifyFontSizeKeyEvent,
  normalizeWheelDeltaY,
  consumeWheelZoomDelta,
} from './fontSize';

const makeKeyEvent = (
  overrides: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key' | 'code'>>
) => ({
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  key: '',
  code: '',
  ...overrides,
});

describe('clampEditorFontSize', () => {
  it('returns default for invalid, empty, or non-finite values', () => {
    expect(clampEditorFontSize(undefined)).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(null)).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(NaN)).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(Infinity)).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(-Infinity)).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize('abc')).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize('')).toBe(DEFAULT_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(true)).toBe(DEFAULT_EDITOR_FONT_SIZE);
  });

  it('rounds numeric values and numeric strings within bounds', () => {
    expect(clampEditorFontSize(14)).toBe(14);
    expect(clampEditorFontSize(15.6)).toBe(16);
    expect(clampEditorFontSize(15.4)).toBe(15);
    expect(clampEditorFontSize('18')).toBe(18);
  });

  it('clamps below min and above max', () => {
    expect(clampEditorFontSize(4)).toBe(MIN_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(9.4)).toBe(MIN_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(40)).toBe(MAX_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(100)).toBe(MAX_EDITOR_FONT_SIZE);
  });
});

describe('stepEditorFontSize', () => {
  it('increments and decrements by 1 px per step', () => {
    expect(stepEditorFontSize(14, 1)).toBe(15);
    expect(stepEditorFontSize(14, -1)).toBe(13);
    expect(stepEditorFontSize(14, 3)).toBe(17);
  });

  it('clamps at min and max bounds', () => {
    expect(stepEditorFontSize(MIN_EDITOR_FONT_SIZE, -1)).toBe(MIN_EDITOR_FONT_SIZE);
    expect(stepEditorFontSize(MAX_EDITOR_FONT_SIZE, 1)).toBe(MAX_EDITOR_FONT_SIZE);
    expect(stepEditorFontSize(11, -5)).toBe(MIN_EDITOR_FONT_SIZE);
    expect(stepEditorFontSize(30, 5)).toBe(MAX_EDITOR_FONT_SIZE);
  });
});

describe('classifyFontSizeKeyEvent', () => {
  it('handles German QWERTZ layout accurately without colliding with dead keys or Ctrl+]', () => {
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '+', code: 'BracketRight' }))).toBe(
      'increase'
    );
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '-', code: 'Slash' }))).toBe(
      'decrease'
    );
    // Dead key `´` on German QWERTZ sits on physical Equal key
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '´', code: 'Equal' }))).toBeNull();
  });

  it('handles US QWERTY layout accurately without colliding with Ctrl+]', () => {
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '=', code: 'Equal' }))).toBe(
      'increase'
    );
    expect(
      classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, shiftKey: true, key: '+', code: 'Equal' }))
    ).toBe('increase');
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '-', code: 'Minus' }))).toBe(
      'decrease'
    );
    expect(
      classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, shiftKey: true, key: '_', code: 'Minus' }))
    ).toBe('decrease');
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: ']', code: 'BracketRight' }))).toBeNull();
  });

  it('handles Numpad keys and Cmd modifier', () => {
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '+', code: 'NumpadAdd' }))).toBe(
      'increase'
    );
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '-', code: 'NumpadSubtract' }))).toBe(
      'decrease'
    );
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '0', code: 'Numpad0' }))).toBe(
      'reset'
    );
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ metaKey: true, key: '=', code: 'Equal' }))).toBe(
      'increase'
    );
  });

  it('handles reset and protects Ctrl+Alt+0 (Normal Paragraph) and Ctrl+Shift+0', () => {
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, key: '0', code: 'Digit0' }))).toBe(
      'reset'
    );
    expect(
      classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, shiftKey: true, key: '0', code: 'Digit0' }))
    ).toBeNull();
    expect(
      classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, altKey: true, key: '0', code: 'Digit0' }))
    ).toBeNull();
    expect(
      classifyFontSizeKeyEvent(makeKeyEvent({ ctrlKey: true, altKey: true, key: '+', code: 'BracketRight' }))
    ).toBeNull();
    expect(classifyFontSizeKeyEvent(makeKeyEvent({ key: '+', code: 'NumpadAdd' }))).toBeNull();
  });
});

describe('normalizeWheelDeltaY', () => {
  it('normalizes pixel, line, and page delta modes', () => {
    expect(normalizeWheelDeltaY(-120, 0)).toBe(-120);
    expect(normalizeWheelDeltaY(1, 1)).toBe(40);
    expect(normalizeWheelDeltaY(-1, 1)).toBe(-40);
    expect(normalizeWheelDeltaY(1, 2)).toBe(120);
  });
});

describe('consumeWheelZoomDelta', () => {
  it('emits at most one step per notched mouse wheel event', () => {
    expect(consumeWheelZoomDelta(0, -120)).toEqual({ steps: 1, nextAccumulated: 0 });
    expect(consumeWheelZoomDelta(0, 120)).toEqual({ steps: -1, nextAccumulated: 0 });
    expect(consumeWheelZoomDelta(0, -53)).toEqual({ steps: 1, nextAccumulated: 0 });
    expect(consumeWheelZoomDelta(0, normalizeWheelDeltaY(1, 1))).toEqual({
      steps: -1,
      nextAccumulated: 0,
    });
  });

  it('accumulates small smooth touchpad deltas until threshold', () => {
    const first = consumeWheelZoomDelta(0, -15, WHEEL_ZOOM_DELTA_THRESHOLD);
    expect(first).toEqual({ steps: 0, nextAccumulated: -15 });

    const second = consumeWheelZoomDelta(first.nextAccumulated, -15, WHEEL_ZOOM_DELTA_THRESHOLD);
    expect(second).toEqual({ steps: 0, nextAccumulated: -30 });

    const third = consumeWheelZoomDelta(second.nextAccumulated, -15, WHEEL_ZOOM_DELTA_THRESHOLD);
    expect(third).toEqual({ steps: 1, nextAccumulated: 0 });
  });

  it('resets accumulated delta immediately when scroll direction reverses', () => {
    const res = consumeWheelZoomDelta(-35, 10, WHEEL_ZOOM_DELTA_THRESHOLD);
    expect(res).toEqual({ steps: 0, nextAccumulated: 10 });
  });

  it('leaves accumulator untouched for zero delta', () => {
    expect(consumeWheelZoomDelta(-20, 0)).toEqual({ steps: 0, nextAccumulated: -20 });
  });
});
