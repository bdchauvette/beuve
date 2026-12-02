import { describe } from 'vitest';

import { splitPatch } from './split-patch.ts';
import { suggestionPreviewsFrom } from './suggestion-previews-from.ts';
import type { SuggestionPreviewChange } from './suggestion-previews-from.ts';
import { createUraItemView } from './testing/create-ura-item-view.ts';
import { test } from './testing/test.ts';

function patch(line: number, text: string): string {
  return `--- a/src/a.ts\n+++ b/src/a.ts\n@@ -${String(line)} +${String(line)} @@\n-old\n+${text}\n`;
}

describe('suggestionPreviewsFrom', () => {
  test('previews each suggestion on its own, headed by its lines unless they are the note’s', ({
    expect,
  }) => {
    const item = createUraItemView({
      suggestions: [
        { path: 'src/a.ts', startLine: 3, endLine: 4, replacement: 'x', patch: 'first\n' },
        { path: 'lib/b.ts', startLine: 2, endLine: 1, replacement: 'one\ntwo' },
        { path: 'lib/b.ts', startLine: 9, endLine: 9, replacement: '' },
      ],
    });
    expect(suggestionPreviewsFrom(item)).toStrictEqual([
      { id: expect.any(String) as unknown, change: { kind: 'patch', patch: 'first\n' } },
      {
        id: expect.any(String) as unknown,
        heading: 'lib/b.ts:L2 (insert before)',
        change: {
          kind: 'not-compared',
          text: 'Couldn’t compare with the head',
          replacement: 'one\ntwo',
        },
      },
      {
        id: expect.any(String) as unknown,
        heading: 'lib/b.ts:L9',
        change: {
          kind: 'not-compared',
          text: 'Couldn’t compare with the head: removes the lines',
          replacement: '',
        },
      },
    ]);
  });

  test('says a suggestion the same as its lines changes nothing, naming the lines', ({
    expect,
  }) => {
    const item = createUraItemView({
      suggestions: [
        { path: 'src/a.ts', startLine: 3, endLine: 4, replacement: 'x', unchanged: true },
        { path: 'lib/b.ts', startLine: 5, endLine: 7, replacement: 'y', unchanged: true },
        { path: 'lib/b.ts', startLine: 9, endLine: 9, replacement: 'z', unchanged: true },
      ],
    });
    expect(
      suggestionPreviewsFrom(item).map((preview) => {
        return [preview.heading, preview.change];
      }),
    ).toStrictEqual([
      [undefined, { kind: 'unchanged', text: 'No change: same as these lines' }],
      ['lib/b.ts:L5–7', { kind: 'unchanged', text: 'No change: same as lines 5–7' }],
      ['lib/b.ts:L9', { kind: 'unchanged', text: 'No change: same as line 9' }],
    ]);
  });

  test('two derived patches of one file never read as one: no header lands inside a hunk', ({
    expect,
  }) => {
    const item = createUraItemView({
      suggestions: [
        { path: 'src/a.ts', startLine: 3, endLine: 4, replacement: 'a', patch: patch(3, 'a') },
        { path: 'src/a.ts', startLine: 1, endLine: 1, replacement: 'b', patch: patch(1, 'b') },
      ],
    });
    const changed = suggestionPreviewsFrom(item).map((preview) => {
      return splitPatch(patchOf(preview.change))
        .filter((line) => line.kind === 'added' || line.kind === 'removed')
        .map((line) => line.text);
    });
    expect(changed).toStrictEqual([
      ['-old', '+a'],
      ['-old', '+b'],
    ]);
  });

  test('has nothing for a note without suggestions', ({ expect }) => {
    expect(suggestionPreviewsFrom(createUraItemView())).toStrictEqual([]);
  });
});

function patchOf(change: SuggestionPreviewChange): string {
  if (change.kind === 'patch') {
    return change.patch;
  }
  return '';
}
