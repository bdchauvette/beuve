import { describe } from 'vitest';

import { createTestUraItem } from '#internal/ura/testing/create-test-ura-item.ts';
import { testUraIds } from '#internal/ura/testing/test-ura-ids.ts';
import type { UraSuggestionDraft } from '#internal/ura/ura-item.ts';
import { okValueFrom } from '#testing/ok-value-from.ts';

import { test } from '../testing/test.ts';
import { withoutUnchangedSuggestions } from './without-unchanged-suggestions.ts';

function texts(files: Record<string, string>): Map<string, Map<string, string>> {
  return new Map([[testUraIds.headSha, new Map(Object.entries(files))]]);
}

/** A test suggestion: `replacement` over `at`, `path:start-end`. */
interface At {
  readonly at: string;
  readonly replacement: string;
}

function on({ at, replacement }: At): UraSuggestionDraft {
  const [path = '', start = '', end = ''] = at.split(/[:-]/u, 3);
  return { path, startLine: Number(start), endLine: Number(end), replacement };
}

describe('withoutUnchangedSuggestions', () => {
  test('leaves out what changes nothing and counts it, keeping the rest in order', ({ expect }) => {
    const item = createTestUraItem({
      suggestions: [
        on({ at: 'a.ts:1-1', replacement: 'ONE' }),
        on({ at: 'a.ts:2-3', replacement: 'two\nthree' }),
        on({ at: 'a.ts:4-3', replacement: 'new' }),
        on({ at: 'b.ts:1-2', replacement: 'x\r\ny\r' }),
        on({ at: 'b.ts:3-3', replacement: 'z' }),
      ],
    });
    const [first, , insertion, , last] = item.suggestions;
    const kept = okValueFrom(
      withoutUnchangedSuggestions(
        item,
        texts({ 'a.ts': 'one\ntwo\nthree\n', 'b.ts': 'x\r\ny\r\nz\r' }),
      ),
    );
    expect(kept.leftOut).toBe(2);
    expect(kept.item.suggestions).toStrictEqual([first, insertion, last]);
  });

  test('ignores the final newline, present or not, and keeps a dropped empty line a change', ({
    expect,
  }) => {
    const item = createTestUraItem({
      suggestions: [
        on({ at: 'a.ts:2-2', replacement: 'b' }),
        on({ at: 'c.ts:2-2', replacement: '' }),
      ],
    });
    const kept = okValueFrom(
      withoutUnchangedSuggestions(item, texts({ 'a.ts': 'a\nb', 'c.ts': 'a\n\nb\n' })),
    );
    expect(kept.leftOut).toBe(1);
    expect(kept.item.suggestions.map((suggestion) => suggestion.path)).toStrictEqual(['c.ts']);
  });

  test('returns the item itself when nothing is unchanged, or its file is unread', ({ expect }) => {
    const item = createTestUraItem({ suggestions: [on({ at: 'a.ts:1-1', replacement: 'a' })] });
    expect(withoutUnchangedSuggestions(item, texts({}))).toStrictEqual({
      ok: true,
      value: { item, leftOut: 0 },
    });
  });

  test('refuses a note that would say nothing without them', ({ expect }) => {
    const item = createTestUraItem({
      title: '',
      body: '',
      suggestions: [
        on({ at: 'a.ts:1-1', replacement: 'a' }),
        on({ at: 'a.ts:2-2', replacement: 'b' }),
      ],
    });
    expect(withoutUnchangedSuggestions(item, texts({ 'a.ts': 'a\nb\n' }))).toStrictEqual({
      ok: false,
      error: {
        code: 'invalid-request',
        message: 'Every suggestion is the same as its lines, and the note says nothing else.',
      },
    });
  });
});
