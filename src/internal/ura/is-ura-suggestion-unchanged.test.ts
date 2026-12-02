import { describe } from 'vitest';

import { isUraSuggestionUnchanged } from './is-ura-suggestion-unchanged.ts';
import type { UraSuggestionRange } from './ura-item.ts';
import { test } from './testing/test.ts';

function suggestion(
  [startLine, endLine]: readonly [number, number],
  replacement: string,
): UraSuggestionRange {
  return { path: 'src/a.ts', startLine, endLine, replacement };
}

describe('isUraSuggestionUnchanged', () => {
  test('is true only when the replacement is exactly the lines it covers', ({ expect }) => {
    const head = 'a\nb\nc\n';
    expect(isUraSuggestionUnchanged(head, suggestion([2, 3], 'b\nc'))).toBe(true);
    expect(isUraSuggestionUnchanged(head, suggestion([1, 1], 'a'))).toBe(true);
    expect(isUraSuggestionUnchanged(head, suggestion([2, 3], 'b\nC'))).toBe(false);
    expect(isUraSuggestionUnchanged(head, suggestion([2, 3], 'b\nc\n'))).toBe(false);
    expect(isUraSuggestionUnchanged(head, suggestion([2, 2], ''))).toBe(false);
  });

  test('keeps a carriage return in its line', ({ expect }) => {
    const head = 'a\r\nb\r\nc\r\n';
    expect(isUraSuggestionUnchanged(head, suggestion([1, 2], 'a\r\nb\r'))).toBe(true);
    expect(isUraSuggestionUnchanged(head, suggestion([2, 2], 'b\r'))).toBe(true);
    expect(isUraSuggestionUnchanged(head, suggestion([1, 2], 'a\nb'))).toBe(false);
    expect(isUraSuggestionUnchanged(head, suggestion([2, 2], 'b'))).toBe(false);
  });

  test('leaves the final newline out of the comparison, present or missing', ({ expect }) => {
    expect(isUraSuggestionUnchanged('a\nb', suggestion([2, 2], 'b'))).toBe(true);
    expect(isUraSuggestionUnchanged('a\nb\n', suggestion([2, 2], 'b'))).toBe(true);
    expect(isUraSuggestionUnchanged('a\nb', suggestion([1, 2], 'a\nb'))).toBe(true);
  });

  test('an empty line is a line: replacing it with no lines is a change', ({ expect }) => {
    expect(isUraSuggestionUnchanged('a\n\nb\n', suggestion([2, 2], ''))).toBe(false);
    expect(isUraSuggestionUnchanged('a\n\nb\n', suggestion([1, 2], 'a\n'))).toBe(true);
  });

  test('an insertion is unchanged only when it inserts nothing', ({ expect }) => {
    expect(isUraSuggestionUnchanged('a\nb\n', suggestion([2, 1], 'a'))).toBe(false);
    expect(isUraSuggestionUnchanged('a\nb\n', suggestion([3, 2], ''))).toBe(true);
    expect(isUraSuggestionUnchanged('', suggestion([1, 0], 'x'))).toBe(false);
  });

  test('lines past the end are out of range, not unchanged', ({ expect }) => {
    expect(isUraSuggestionUnchanged('a\n', suggestion([2, 2], ''))).toBe(false);
  });
});
