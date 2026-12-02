import { describe } from 'vitest';

import { isSuggestionUnchanged } from './is-suggestion-unchanged.ts';
import { linesTextFrom } from './lines-text-from.ts';
import { test } from './testing/test.ts';

/** A field's text over lines `startLine`–`endLine` of a file's contents. */
interface FieldOver {
  readonly contents: string;
  readonly lines: readonly [number, number];
  readonly text: string;
}

/** Whether the field changes nothing, with its head text read as the review reads it. */
function isUnchangedOver({ contents, lines, text }: FieldOver): boolean {
  const [startLine, endLine] = lines;
  const head = linesTextFrom(contents, { startLine, endLine }) ?? '';
  return isSuggestionUnchanged({ text, head, lineCount: endLine - startLine + 1 });
}

describe('isSuggestionUnchanged', () => {
  test('is true only for exactly the lines’ text', ({ expect }) => {
    expect(isUnchangedOver({ contents: 'a\nb\nc\n', lines: [2, 3], text: 'b\nc' })).toBe(true);
    expect(isUnchangedOver({ contents: 'a\nb\nc\n', lines: [2, 3], text: 'b\nC' })).toBe(false);
    expect(isUnchangedOver({ contents: 'a\nb\nc\n', lines: [2, 3], text: 'b\nc\n' })).toBe(false);
    expect(isUnchangedOver({ contents: 'a\nb\nc\n', lines: [2, 3], text: 'b' })).toBe(false);
  });

  test('keeps a carriage return in its line', ({ expect }) => {
    expect(isUnchangedOver({ contents: 'a\r\nb\r\nc\r\n', lines: [1, 2], text: 'a\r\nb\r' })).toBe(
      true,
    );
    expect(isUnchangedOver({ contents: 'a\r\nb\r\nc\r\n', lines: [2, 2], text: 'b\r' })).toBe(true);
    expect(isUnchangedOver({ contents: 'a\r\nb\r\nc\r\n', lines: [1, 2], text: 'a\nb' })).toBe(
      false,
    );
  });

  test('leaves the file’s final newline out, present or missing', ({ expect }) => {
    expect(isUnchangedOver({ contents: 'a\nb', lines: [2, 2], text: 'b' })).toBe(true);
    expect(isUnchangedOver({ contents: 'a\nb\n', lines: [2, 2], text: 'b' })).toBe(true);
  });

  test('an empty line is a line, and an empty field over it removes it', ({ expect }) => {
    expect(isUnchangedOver({ contents: 'a\n\nb\n', lines: [2, 2], text: '' })).toBe(false);
    expect(isUnchangedOver({ contents: 'a\n\n\nb\n', lines: [2, 3], text: '\n' })).toBe(true);
  });

  test('an insertion is unchanged only while it inserts nothing', ({ expect }) => {
    expect(isUnchangedOver({ contents: 'a\nb\n', lines: [2, 1], text: '' })).toBe(true);
    expect(isUnchangedOver({ contents: 'a\nb\n', lines: [2, 1], text: 'a' })).toBe(false);
  });
});
