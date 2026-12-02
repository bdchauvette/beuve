import type { AutoeditDropsView } from '#contract/ipc-contract.ts';

import { countNoun } from './count-noun.ts';
import { nounFor } from './noun-for.ts';
import type { NounForms } from './noun-for.ts';

/**
 * Why main left suggestions out, as they read after a count, in the order ties are listed: the
 * likeliest first.
 */
const reasons: readonly (readonly [keyof AutoeditDropsView, NounForms])[] = [
  [
    'notShown',
    { one: 'outside the lines it was shown', other: 'outside the lines they were shown' },
  ],
  ['overlapping', { one: 'overlapping another', other: 'overlapping another' }],
  ['unchanged', { one: 'the same as its lines', other: 'the same as their lines' }],
  ['pastEnd', { one: 'past the end of the file', other: 'past the end of the file' }],
  ['notText', { one: 'not in a text file', other: 'not in text files' }],
  ['tooLarge', { one: 'too large', other: 'too large' }],
  [
    'overLimit',
    { one: 'over the note’s suggestion limit', other: 'over the note’s suggestion limit' },
  ],
  ['emptyInsertion', { one: 'inserting nothing', other: 'inserting nothing' }],
  [
    'unknownId',
    {
      one: 'revising a suggestion the note doesn’t have',
      other: 'revising suggestions the note doesn’t have',
    },
  ],
  [
    'repeatedId',
    {
      one: 'revising a suggestion already revised',
      other: 'revising suggestions already revised',
    },
  ],
  ['malformed', { one: 'malformed', other: 'malformed' }],
];

/**
 * The result line after an ✨ Autoedit (ADR 0125, amendment "Autoedit: body and suggestions"):
 * "Autoedited", and when main left suggestions out, how many and why: "Autoedited · 1 suggestion
 * left out: outside the lines it was shown", or with several reasons, the most frequent first,
 * "Autoedited · 3 suggestions left out: 2 outside the lines they were shown, 1 overlapping
 * another". Pure.
 */
export function describeAutoeditResult(dropped: AutoeditDropsView): string {
  const counted = reasons
    .map(([reason, phrase]) => {
      return { count: dropped[reason], phrase };
    })
    .filter((reason) => reason.count > 0)
    .toSorted((a, b) => b.count - a.count);
  const total = counted.reduce((sum, reason) => {
    return sum + reason.count;
  }, 0);
  if (total === 0) {
    return 'Autoedited';
  }
  const why = whyFrom(counted);
  return `Autoedited · ${countNoun(total, 'suggestion')} left out: ${why}`;
}

/** One reason as its phrase alone; several, each after its count. */
function whyFrom(counted: readonly CountedReason[]): string {
  const [only] = counted;
  if (only !== undefined && counted.length === 1) {
    return nounFor(only.count, only.phrase);
  }
  return counted
    .map((reason) => {
      return `${String(reason.count)} ${nounFor(reason.count, reason.phrase)}`;
    })
    .join(', ');
}

interface CountedReason {
  readonly count: number;
  readonly phrase: NounForms;
}
