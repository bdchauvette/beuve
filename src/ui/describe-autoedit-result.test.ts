import { describe } from 'vitest';

import type { AutoeditDropsView } from '#contract/ipc-contract.ts';

import { describeAutoeditResult } from './describe-autoedit-result.ts';
import { test } from './testing/test.ts';

function drops(counts: Partial<AutoeditDropsView> = {}): AutoeditDropsView {
  return {
    malformed: 0,
    unknownId: 0,
    repeatedId: 0,
    emptyInsertion: 0,
    tooLarge: 0,
    notShown: 0,
    notText: 0,
    pastEnd: 0,
    unchanged: 0,
    overlapping: 0,
    overLimit: 0,
    ...counts,
  };
}

describe('describeAutoeditResult', () => {
  test.for<[Partial<AutoeditDropsView>, string]>([
    [{}, 'Autoedited'],
    [{ notShown: 1 }, 'Autoedited · 1 suggestion left out: outside the lines it was shown'],
    [{ notShown: 2 }, 'Autoedited · 2 suggestions left out: outside the lines they were shown'],
    [{ overlapping: 1 }, 'Autoedited · 1 suggestion left out: overlapping another'],
    [{ pastEnd: 1 }, 'Autoedited · 1 suggestion left out: past the end of the file'],
    [{ notText: 3 }, 'Autoedited · 3 suggestions left out: not in text files'],
    [{ tooLarge: 1 }, 'Autoedited · 1 suggestion left out: too large'],
    [{ overLimit: 2 }, 'Autoedited · 2 suggestions left out: over the note’s suggestion limit'],
    [{ emptyInsertion: 1 }, 'Autoedited · 1 suggestion left out: inserting nothing'],
    [{ unchanged: 1 }, 'Autoedited · 1 suggestion left out: the same as its lines'],
    [
      { unchanged: 2, overlapping: 1 },
      'Autoedited · 3 suggestions left out: 2 the same as their lines, 1 overlapping another',
    ],
    [
      { unknownId: 1 },
      'Autoedited · 1 suggestion left out: revising a suggestion the note doesn’t have',
    ],
    [
      { repeatedId: 2 },
      'Autoedited · 2 suggestions left out: revising suggestions already revised',
    ],
    [{ malformed: 1 }, 'Autoedited · 1 suggestion left out: malformed'],
    [
      { overlapping: 1, notShown: 2 },
      'Autoedited · 3 suggestions left out: 2 outside the lines they were shown, 1 overlapping another',
    ],
    [
      { malformed: 1, tooLarge: 1, pastEnd: 1 },
      'Autoedited · 3 suggestions left out: 1 past the end of the file, 1 too large, 1 malformed',
    ],
    [
      { malformed: 3, notShown: 1 },
      'Autoedited · 4 suggestions left out: 3 malformed, 1 outside the lines it was shown',
    ],
  ])('%o reads %s', ([counts, text], { expect }) => {
    expect(describeAutoeditResult(drops(counts))).toBe(text);
  });
});
