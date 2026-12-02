import type {
  AutoeditDropsView,
  AutoeditSuggestionDraftView,
  AutoeditSuggestionView,
} from '#contract/ipc-contract.ts';
import type { ShownLines } from '#internal/chat/build-note-draft-prompt.ts';
import { noteSuggestionIdFrom } from '#internal/chat/note-suggestion-id-from.ts';
import type { UraHeadTexts } from '#internal/ura/compile-ura-artifact.ts';
import { isUraSuggestionUnchanged } from '#internal/ura/is-ura-suggestion-unchanged.ts';
import { uraSuggestionLimits } from '#internal/ura/ura-suggestion-limits.ts';

import { checkSuggestionRanges } from '../ura/check-suggestion-ranges.ts';
import type { ProposedSuggestion } from './parse-autoedit-answer.ts';

/** What an autoedit answer's suggestions are checked against. */
export interface AutoeditSuggestionContext {
  /** The draft's suggestions as sent, in order: the prompt's s1, s2, …. */
  readonly existing: readonly AutoeditSuggestionDraftView[];
  /** The head lines the prompt showed. */
  readonly shownLines: readonly ShownLines[];
  readonly headSha: string;
  /** The text of every file the answer's suggestions name, at `headSha`. */
  readonly texts: UraHeadTexts;
}

/** Why the check left suggestions out: every reason but `malformed`, which the parse counts. */
export type CheckedAutoeditDrops = Omit<AutoeditDropsView, 'malformed'>;

/** The suggestions an autoedit keeps, and how many it proposed were left out, by why. */
export interface CheckedAutoeditSuggestions {
  readonly suggestions: readonly AutoeditSuggestionView[];
  readonly dropped: CheckedAutoeditDrops;
}

/** A reason the check leaves a suggestion out. */
type DropReason = keyof CheckedAutoeditDrops;

/** A proposal that passed the checks of its own, with the draft suggestion it revises. */
interface Candidate {
  readonly suggestion: ProposedSuggestion;
  readonly revises?: AutoeditSuggestionDraftView;
}

/**
 * Keeps the suggestions of an ✨ Autoedit answer that are safe to put in the form (ADR 0125,
 * amendment "Autoedit: body and suggestions") and counts the rest as dropped, each under the
 * first check it failed, so the form can say why. A suggestion is kept when its `id` is one of
 * the draft's (each revised once) or absent; it is on lines the prompt showed, inside the file at
 * the head (`checkSuggestionRanges`) and changes them (`unchanged` otherwise, ADR 0162's amendment
 * "Unchanged suggestions"); it is within `uraSuggestionLimits`; and it overlaps no other
 * suggestion the note would have. Revisions are placed first, against every other draft
 * suggestion as it was and as revised, then new ones in order, against the suggestions the note
 * would then have. A draft suggestion the answer leaves out, or whose revision is dropped, stays
 * as it was: an answer can't remove one. A revision that changes nothing is no change. Pure.
 */
export function checkAutoeditSuggestions(
  proposed: readonly ProposedSuggestion[],
  context: AutoeditSuggestionContext,
): CheckedAutoeditSuggestions {
  const byId = new Map(
    context.existing.map((suggestion, index) => {
      return [noteSuggestionIdFrom(index), suggestion];
    }),
  );
  const revised = new Set<string>();
  const candidates: Candidate[] = [];
  const dropped: Record<DropReason, number> = {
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
  };
  for (const suggestion of proposed) {
    let revises: AutoeditSuggestionDraftView | undefined;
    if (suggestion.id !== undefined) {
      revises = byId.get(suggestion.id);
      if (revises === undefined) {
        dropped.unknownId += 1;
        continue;
      }
      if (revised.has(revises.key)) {
        dropped.repeatedId += 1;
        continue;
      }
      revised.add(revises.key);
    }
    if (revises !== undefined && isSameSuggestion(revises, suggestion)) {
      continue;
    }
    const rejection = rejectionOf(suggestion, context);
    if (rejection !== undefined) {
      dropped[rejection] += 1;
      continue;
    }
    candidates.push({ suggestion, ...(revises !== undefined && { revises }) });
  }
  const placed: Lines[] = [];
  const kept: AutoeditSuggestionView[] = [];
  const revisions = candidates.filter((candidate) => candidate.revises !== undefined);
  for (const { suggestion, revises } of revisions) {
    const others = context.existing.filter((existing) => existing.key !== revises?.key);
    if ([...others, ...placed].some((lines) => isOverlapping(lines, suggestion))) {
      dropped.overlapping += 1;
      continue;
    }
    placed.push(suggestion);
    kept.push(viewOf(suggestion, revises));
  }
  let count = context.existing.length;
  const additions = candidates.filter((candidate) => candidate.revises === undefined);
  const replaced = new Set(kept.map((suggestion) => suggestion.key));
  const unrevised = context.existing.filter((suggestion) => !replaced.has(suggestion.key));
  for (const { suggestion } of additions) {
    if (count >= uraSuggestionLimits.maxSuggestions) {
      dropped.overLimit += 1;
      continue;
    }
    if ([...unrevised, ...placed].some((lines) => isOverlapping(lines, suggestion))) {
      dropped.overlapping += 1;
      continue;
    }
    count += 1;
    placed.push(suggestion);
    kept.push(viewOf(suggestion, undefined));
  }
  return { suggestions: kept, dropped };
}

/** The lines a suggestion is on. */
type Lines = Pick<ProposedSuggestion, 'path' | 'startLine' | 'endLine'>;

function isSameSuggestion(
  existing: AutoeditSuggestionDraftView,
  proposed: ProposedSuggestion,
): boolean {
  return (
    existing.path === proposed.path &&
    existing.startLine === proposed.startLine &&
    existing.endLine === proposed.endLine &&
    existing.replacement === proposed.replacement
  );
}

/**
 * The first check a suggestion fails on its own (the limits, shown lines, the file at the head,
 * whether it changes its lines), or `undefined` when it passes them all.
 */
function rejectionOf(
  suggestion: ProposedSuggestion,
  context: AutoeditSuggestionContext,
): DropReason | undefined {
  const { startLine, endLine, replacement } = suggestion;
  if (replacement === '' && endLine === startLine - 1) {
    return 'emptyInsertion';
  }
  if (new TextEncoder().encode(replacement).length > uraSuggestionLimits.maxReplacementBytes) {
    return 'tooLarge';
  }
  if (!isShown(suggestion, context.shownLines)) {
    return 'notShown';
  }
  const text = context.texts.get(context.headSha)?.get(suggestion.path);
  if (text === undefined) {
    return 'notText';
  }
  const ranges = checkSuggestionRanges(
    { headSha: context.headSha, suggestions: [suggestion] },
    context.texts,
  );
  if (!ranges.ok) {
    return 'pastEnd';
  }
  if (isUraSuggestionUnchanged(text, suggestion)) {
    return 'unchanged';
  }
  return undefined;
}

/**
 * Whether the prompt showed the lines: a replacement's lines all lie in one shown run, and an
 * insertion's place touches one (the line before it or the line it comes before).
 */
function isShown(lines: Lines, shown: readonly ShownLines[]): boolean {
  const runs = shown.filter((run) => run.path === lines.path);
  if (lines.endLine === lines.startLine - 1) {
    return runs.some((run) => run.start <= lines.startLine && lines.startLine <= run.end + 1);
  }
  return runs.some((run) => run.start <= lines.startLine && lines.endLine <= run.end);
}

/**
 * Whether two suggestions overlap as `validateUraItem` rules out: on one path they share a line,
 * insert at the same place, or one inserts between the other's lines.
 */
function isOverlapping(a: Lines, b: Lines): boolean {
  if (a.path !== b.path) {
    return false;
  }
  const isInsertion = (lines: Lines): boolean => lines.endLine === lines.startLine - 1;
  if (isInsertion(a) && isInsertion(b)) {
    return a.startLine === b.startLine;
  }
  if (isInsertion(a)) {
    return b.startLine < a.startLine && a.startLine <= b.endLine;
  }
  if (isInsertion(b)) {
    return a.startLine < b.startLine && b.startLine <= a.endLine;
  }
  return a.startLine <= b.endLine && b.startLine <= a.endLine;
}

function viewOf(
  suggestion: ProposedSuggestion,
  revises: AutoeditSuggestionDraftView | undefined,
): AutoeditSuggestionView {
  const { path, startLine, endLine, replacement } = suggestion;
  return {
    ...(revises !== undefined && { key: revises.key }),
    path,
    startLine,
    endLine,
    replacement,
  };
}
