import { describe } from 'vitest';

import { inPlaceShortcutOf } from './in-place-shortcut-of.ts';
import { test } from './testing/test.ts';

describe('inPlaceShortcutOf', () => {
  test('writes a command’s in-place keys the platform’s way', ({ expect }) => {
    expect(inPlaceShortcutOf('suggestion-move', 'mac')).toBe('⌥↑ ⌥↓');
    expect(inPlaceShortcutOf('suggestion-move', 'linux')).toBe('Alt+↑ Alt+↓');
    expect(inPlaceShortcutOf('note-select-all', 'linux')).toBe('Ctrl+A');
  });

  test('is empty for a command without in-place keys', ({ expect }) => {
    expect(inPlaceShortcutOf('toggle-reviewed', 'mac')).toBe('');
  });
});
