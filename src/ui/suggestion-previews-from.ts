import type { UraItemView, UraSuggestionView } from '#contract/ipc-contract.ts';

import { describeSuggestionLines } from './describe-suggestion-lines.ts';
import { isOnNoteLines } from './is-on-note-lines.ts';

/** One suggestion of a note as the notes list previews it. */
export interface SuggestionPreview {
  readonly id: string;
  /** `path:Lstart–end`, raw (render it with `pathText`); absent when it is the note's own lines. */
  readonly heading?: string;
  readonly change: SuggestionPreviewChange;
}

/**
 * What a suggestion changes: its own one-file unified diff (for `beuve-patch-preview`); nothing, in
 * a muted line ("No change: same as lines 3–5"); or, when main couldn't compare it with the head,
 * a muted line saying so and its replacement as plain code (`''` removes the lines).
 */
export type SuggestionPreviewChange =
  | { readonly kind: 'patch'; readonly patch: string }
  | { readonly kind: 'unchanged'; readonly text: string }
  | { readonly kind: 'not-compared'; readonly text: string; readonly replacement: string };

/**
 * A note's suggestions, each previewed on its own (ADR 0162): its derived patch; "No change" for
 * one main found to be the same as its lines (amendment "Unchanged suggestions"); or, when main
 * couldn't derive a patch (the file unread at the note's head), its replacement under a line that
 * says it wasn't compared, never dressed up as a diff. Each is a separate preview, since joined
 * patches read as one file's diff with the next file's header inside it. Empty for a note without
 * suggestions. Pure.
 */
export function suggestionPreviewsFrom(item: UraItemView): SuggestionPreview[] {
  return item.suggestions.map((suggestion): SuggestionPreview => {
    const isOwnLines = isOnNoteLines(suggestion, item.anchor);
    return {
      id: suggestion.id,
      ...(!isOwnLines && { heading: describeSuggestionLines(suggestion).heading }),
      change: changeOf(suggestion, isOwnLines),
    };
  });
}

function changeOf(suggestion: UraSuggestionView, isOwnLines: boolean): SuggestionPreviewChange {
  if (suggestion.patch !== undefined) {
    return { kind: 'patch', patch: suggestion.patch };
  }
  if (suggestion.unchanged === true) {
    return { kind: 'unchanged', text: `No change: same as ${linesOf(suggestion, isOwnLines)}` };
  }
  const { replacement } = suggestion;
  if (replacement === '') {
    return {
      kind: 'not-compared',
      text: 'Couldn’t compare with the head: removes the lines',
      replacement,
    };
  }
  return { kind: 'not-compared', text: 'Couldn’t compare with the head', replacement };
}

/** "these lines" for the note's own, else "line 3" or "lines 3–5" (an insertion has none). */
function linesOf({ startLine, endLine }: UraSuggestionView, isOwnLines: boolean): string {
  if (isOwnLines) {
    return 'these lines';
  }
  if (endLine < startLine) {
    return 'no lines';
  }
  if (startLine === endLine) {
    return `line ${String(startLine)}`;
  }
  return `lines ${String(startLine)}–${String(endLine)}`;
}
