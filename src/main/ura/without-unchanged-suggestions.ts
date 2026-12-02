import type { IpcResult } from '#contract/ipc-contract.ts';
import type { UraHeadTexts } from '#internal/ura/compile-ura-artifact.ts';
import { isUraSuggestionUnchanged } from '#internal/ura/is-ura-suggestion-unchanged.ts';
import type { UraItem } from '#internal/ura/ura-item.ts';
import { err } from '#x/result/err.ts';
import { ok } from '#x/result/ok.ts';

/** An item to save without its unchanged suggestions, and how many it had. */
export interface UnchangedLeftOut {
  readonly item: UraItem;
  readonly leftOut: number;
}

/**
 * The item about to be saved without the suggestions that change nothing: those whose
 * replacement is exactly the text of their lines in `texts` at the item's head (ADR 0162,
 * amendment "Unchanged suggestions"). Main is the authority, since it reads the head. An item
 * that would then say nothing is refused, with a reason the form shows. A suggestion whose file
 * isn't in `texts` is kept: checking its range refuses it first. Pure.
 */
export function withoutUnchangedSuggestions(
  item: UraItem,
  texts: UraHeadTexts,
): IpcResult<UnchangedLeftOut> {
  const files = texts.get(item.headSha);
  const suggestions = item.suggestions.filter((suggestion) => {
    const text = files?.get(suggestion.path);
    return text === undefined || !isUraSuggestionUnchanged(text, suggestion);
  });
  const leftOut = item.suggestions.length - suggestions.length;
  if (leftOut === 0) {
    return ok({ item, leftOut });
  }
  if (item.title === '' && item.body.trim() === '' && suggestions.length === 0) {
    return err({
      code: 'invalid-request',
      message: unchangedOnlyMessage(leftOut),
    });
  }
  return ok({ item: { ...item, suggestions }, leftOut });
}

function unchangedOnlyMessage(count: number): string {
  if (count === 1) {
    return 'The suggestion is the same as its lines, and the note says nothing else.';
  }
  return 'Every suggestion is the same as its lines, and the note says nothing else.';
}
