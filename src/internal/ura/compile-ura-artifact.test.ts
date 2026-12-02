import { describe } from 'vitest';

import { okValueFrom } from '#testing/ok-value-from.ts';

import { buildAgentReview } from './build-agent-review.ts';
import { buildGithubReview } from './build-github-review.ts';
import { compileUraArtifact } from './compile-ura-artifact.ts';
import type { UraArtifactInput } from './compile-ura-artifact.ts';
import type { LineMapping } from './line-mapping.ts';
import { createTestUraItem } from './testing/create-test-ura-item.ts';
import { testUraIds } from './testing/test-ura-ids.ts';
import type { UraSummary } from './ura-artifact.ts';
import { test } from './testing/test.ts';

function input(overrides: Partial<UraArtifactInput> = {}): UraArtifactInput {
  return { summary: summary(), items: [], lineMappings: [], ...overrides };
}

describe('compileUraArtifact', () => {
  test('keeps staged items in order and places them on the head', ({ expect }) => {
    const current = createTestUraItem({
      id: testUraIds.itemId(1),
      headSha: testUraIds.laterHeadSha,
      severity: 'nitpick',
    });
    const older = createTestUraItem({ id: testUraIds.itemId(2), severity: 'issue' });
    const withdrawn = createTestUraItem({
      id: testUraIds.itemId(3),
      status: { kind: 'withdrawn' },
    });
    const result = compileUraArtifact(
      input({ items: [current, withdrawn, older], lineMappings: [mapping()] }),
    );
    expect(result).toStrictEqual({
      ok: true,
      value: {
        summary: summary(),
        entries: [
          {
            item: current,
            placement: { kind: 'current', anchor: current.anchor },
            suggestions: [],
          },
          {
            item: older,
            placement: {
              kind: 'current',
              anchor: { kind: 'lines', path: 'src/app.ts', startLine: 12, endLine: 14 },
            },
            suggestions: [],
          },
        ],
        verdict: { value: 'comment', source: 'derived' },
      },
    });
  });

  test('places each suggestion on its own and derives its patch from the head texts', ({
    expect,
  }) => {
    const item = createTestUraItem({
      suggestions: [
        { path: 'src/app.ts', startLine: 4, endLine: 4, replacement: 'D' },
        { path: 'src/app.ts', startLine: 1, endLine: 1, replacement: 'A' },
        { path: 'src/app.ts', startLine: 3, endLine: 2, replacement: 'new' },
        { path: 'lib/x.ts', startLine: 1, endLine: 1, replacement: 'y' },
      ],
    });
    const [moved, touched, inserted, unread] = item.suggestions;
    const changed: LineMapping = {
      ...mapping(),
      files: [
        {
          kind: 'modified',
          path: 'src/app.ts',
          hunks: [{ oldStart: 1, oldCount: 1, newStart: 1, newCount: 3 }],
        },
      ],
    };
    const headTexts = new Map([[testUraIds.headSha, new Map([['src/app.ts', 'a\nb\nc\nd\n']])]]);
    const result = compileUraArtifact(input({ items: [item], lineMappings: [changed], headTexts }));
    expect(result.ok && result.value.entries[0]?.suggestions).toStrictEqual([
      {
        suggestion: moved,
        placement: { kind: 'current', suggestion: { ...moved, startLine: 6, endLine: 6 } },
        patch: '--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,4 +1,4 @@\n a\n b\n c\n-d\n+D\n',
      },
      {
        suggestion: touched,
        placement: { kind: 'outdated', reason: 'lines-changed' },
        patch: '--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,4 +1,4 @@\n-a\n+A\n b\n c\n d\n',
      },
      {
        suggestion: inserted,
        placement: { kind: 'current', suggestion: { ...inserted, startLine: 5, endLine: 4 } },
        patch: '--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,4 +1,5 @@\n a\n b\n+new\n c\n d\n',
      },
      {
        suggestion: unread,
        placement: { kind: 'current', suggestion: unread },
      },
    ]);
  });

  test('leaves out stored suggestions that change nothing, and an item left saying nothing', ({
    expect,
  }) => {
    const item = createTestUraItem({
      suggestions: [
        { path: 'src/app.ts', startLine: 1, endLine: 2, replacement: 'a\r\nb\r' },
        { path: 'src/app.ts', startLine: 3, endLine: 3, replacement: 'C' },
        { path: 'src/app.ts', startLine: 4, endLine: 4, replacement: 'd' },
        { path: 'lib/x.ts', startLine: 1, endLine: 1, replacement: 'y' },
      ],
    });
    const [, changed, , unread] = item.suggestions;
    const silent = createTestUraItem({
      id: testUraIds.itemId(2),
      title: '',
      body: ' ',
      suggestions: [{ path: 'src/app.ts', startLine: 4, endLine: 4, replacement: 'd' }],
    });
    const headTexts = new Map([
      [testUraIds.headSha, new Map([['src/app.ts', 'a\r\nb\r\nc\r\nd']])],
    ]);
    const compiled = compileUraArtifact(
      input({ items: [item, silent], lineMappings: [mapping()], headTexts }),
    );
    const { entries } = okValueFrom(compiled);
    expect(entries.map((entry) => entry.item.id)).toStrictEqual([item.id]);
    expect(entries[0]?.item.suggestions).toStrictEqual([changed, unread]);
    expect(entries[0]?.suggestions.map((placed) => placed.suggestion)).toStrictEqual([
      changed,
      unread,
    ]);
  });

  test('numbers GitHub suggestions and exports without the stored no-ops', ({ expect }) => {
    const item = createTestUraItem({
      headSha: testUraIds.laterHeadSha,
      anchor: { kind: 'file', path: 'src/app.ts' },
      title: 'Rename',
      suggestions: [
        { path: 'src/app.ts', startLine: 1, endLine: 1, replacement: 'one' },
        { path: 'src/app.ts', startLine: 2, endLine: 2, replacement: 'b' },
        { path: 'src/app.ts', startLine: 3, endLine: 3, replacement: 'three' },
      ],
    });
    const headTexts = new Map([[testUraIds.laterHeadSha, new Map([['src/app.ts', 'a\nb\nc\n']])]]);
    const artifact = okValueFrom(compileUraArtifact(input({ items: [item], headTexts })));
    const review = buildGithubReview(artifact, {
      commentableRanges: new Map([['src/app.ts', [{ start: 1, end: 3 }]]]),
    });
    expect(review.payload.comments.map((comment) => comment.body.split('\n', 1)[0])).toStrictEqual([
      'Suggestion 1 of 2 for **Rename**',
      'Suggestion 2 of 2 for **Rename**',
    ]);
    expect(review.payload.comments.map((comment) => comment.line)).toStrictEqual([1, 3]);
    const exported = buildAgentReview(artifact).items[0]?.suggestions;
    expect(exported?.map((suggestion) => suggestion.replacement)).toStrictEqual(['one', 'three']);
  });

  test('marks items outdated without a mapping to this head', ({ expect }) => {
    const older = createTestUraItem();
    const elsewhere: LineMapping = { ...mapping(), toHeadSha: 'd'.repeat(40) };
    const result = compileUraArtifact(input({ items: [older], lineMappings: [elsewhere] }));
    expect(result.ok && result.value.entries[0]?.placement).toStrictEqual({
      kind: 'outdated',
      reason: 'no-line-mapping',
    });
  });

  test('marks items outdated when their lines changed', ({ expect }) => {
    const touched: LineMapping = {
      ...mapping(),
      files: [
        {
          kind: 'modified',
          path: 'src/app.ts',
          hunks: [{ oldStart: 11, oldCount: 1, newStart: 11, newCount: 1 }],
        },
      ],
    };
    const result = compileUraArtifact(
      input({ items: [createTestUraItem()], lineMappings: [touched] }),
    );
    expect(result.ok && result.value.entries[0]?.placement).toStrictEqual({
      kind: 'outdated',
      reason: 'lines-changed',
    });
  });

  test('takes a chosen verdict and keeps the derived one', ({ expect }) => {
    const items = [createTestUraItem({ severity: 'nitpick' })];
    const chosen = compileUraArtifact(input({ items, verdict: 'comment' }));
    expect(chosen.ok && chosen.value.verdict).toStrictEqual({
      value: 'comment',
      source: 'chosen',
      derived: 'approve',
    });
    const same = compileUraArtifact(input({ items, verdict: 'approve' }));
    expect(same.ok && same.value.verdict).toStrictEqual({ value: 'approve', source: 'derived' });
  });

  test('refuses to approve over a staged blocking note, but not a withdrawn one', ({ expect }) => {
    const blocking = createTestUraItem({ id: testUraIds.itemId(7), blocking: true });
    expect(compileUraArtifact(input({ items: [blocking], verdict: 'approve' }))).toStrictEqual({
      ok: false,
      error: { kind: 'approve-over-blocking', itemIds: [testUraIds.itemId(7)] },
    });
    const withdrawn = createTestUraItem({ blocking: true, status: { kind: 'withdrawn' } });
    expect(compileUraArtifact(input({ items: [withdrawn], verdict: 'approve' })).ok).toBe(true);
  });

  test('refuses items from another session', ({ expect }) => {
    const foreign = createTestUraItem({ sessionId: testUraIds.otherSessionId });
    expect(compileUraArtifact(input({ items: [foreign] }))).toStrictEqual({
      ok: false,
      error: { kind: 'foreign-item', itemId: foreign.id },
    });
  });
});

function summary(): UraSummary {
  return {
    sessionId: testUraIds.sessionId,
    change: { kind: 'local', repoPath: '/repo', baseRef: 'main', headRef: 'feature' },
    baseSha: testUraIds.baseSha,
    headSha: testUraIds.laterHeadSha,
    scope: { kind: 'full' },
  };
}

function mapping(): LineMapping {
  return {
    fromHeadSha: testUraIds.headSha,
    toHeadSha: testUraIds.laterHeadSha,
    files: [
      {
        kind: 'modified',
        path: 'src/app.ts',
        hunks: [{ oldStart: 1, oldCount: 0, newStart: 2, newCount: 2 }],
      },
    ],
  };
}
