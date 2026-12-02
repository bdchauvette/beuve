import { describe } from 'vitest';

import type { SuggestionFieldView } from './suggestion-field-view.ts';
import { suggestionFieldsAfterMove } from './suggestion-fields-after-move.ts';
import { test } from './testing/test.ts';

function fieldsKeyed(...keys: readonly string[]): SuggestionFieldView[] {
  return keys.map((key, index): SuggestionFieldView => {
    return {
      key,
      id: `id-${key}`,
      headSha: 'a'.repeat(40),
      path: 'src/a.ts',
      startLine: index * 10 + 1,
      endLine: index * 10 + 2,
    };
  });
}

function keysOf(fields: readonly SuggestionFieldView[]): string[] {
  return fields.map((field) => field.key);
}

describe('suggestionFieldsAfterMove', () => {
  test('steps a field up or down past its neighbor', ({ expect }) => {
    const fields = fieldsKeyed('a', 'b', 'c');
    const up = suggestionFieldsAfterMove(fields, { kind: 'step', key: 'b', step: -1 });
    expect(keysOf(up)).toStrictEqual(['b', 'a', 'c']);
    const down = suggestionFieldsAfterMove(fields, { kind: 'step', key: 'b', step: 1 });
    expect(keysOf(down)).toStrictEqual(['a', 'c', 'b']);
  });

  test('leaves the order alone for a step past either end', ({ expect }) => {
    const fields = fieldsKeyed('a', 'b', 'c');
    const first = suggestionFieldsAfterMove(fields, { kind: 'step', key: 'a', step: -1 });
    expect(keysOf(first)).toStrictEqual(['a', 'b', 'c']);
    const last = suggestionFieldsAfterMove(fields, { kind: 'step', key: 'c', step: 1 });
    expect(keysOf(last)).toStrictEqual(['a', 'b', 'c']);
  });

  test('drops a field before or after another', ({ expect }) => {
    const fields = fieldsKeyed('a', 'b', 'c', 'd');
    const cases = [
      { key: 'd', targetKey: 'a', side: 'before', expected: ['d', 'a', 'b', 'c'] },
      { key: 'a', targetKey: 'd', side: 'after', expected: ['b', 'c', 'd', 'a'] },
      { key: 'a', targetKey: 'c', side: 'before', expected: ['b', 'a', 'c', 'd'] },
      { key: 'c', targetKey: 'a', side: 'after', expected: ['a', 'c', 'b', 'd'] },
      { key: 'b', targetKey: 'a', side: 'after', expected: ['a', 'b', 'c', 'd'] },
    ] as const;
    for (const { key, targetKey, side, expected } of cases) {
      const moved = suggestionFieldsAfterMove(fields, { kind: 'beside', key, targetKey, side });
      expect(keysOf(moved), `${key} ${side} ${targetKey}`).toStrictEqual(expected);
    }
  });

  test('leaves the order alone for a drop on itself or an unknown key', ({ expect }) => {
    const fields = fieldsKeyed('a', 'b', 'c');
    for (const move of [
      { kind: 'beside', key: 'b', targetKey: 'b', side: 'before' },
      { kind: 'beside', key: 'b', targetKey: 'x', side: 'after' },
      { kind: 'beside', key: 'x', targetKey: 'a', side: 'before' },
      { kind: 'step', key: 'x', step: 1 },
    ] as const) {
      expect(keysOf(suggestionFieldsAfterMove(fields, move))).toStrictEqual(['a', 'b', 'c']);
    }
  });

  test('keeps each field as it was, its id included', ({ expect }) => {
    const fields = fieldsKeyed('a', 'b');
    const [a, b] = fields;
    expect(suggestionFieldsAfterMove(fields, { kind: 'step', key: 'a', step: 1 })).toStrictEqual([
      b,
      a,
    ]);
    expect(fields.map((field) => field.key)).toStrictEqual(['a', 'b']);
  });
});
