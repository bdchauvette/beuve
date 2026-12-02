import { suggestedPatchFrom } from './suggested-patch-from.ts';
import type { UraSuggestionRange } from './ura-item.ts';

/**
 * Whether a suggestion changes nothing (ADR 0162, amendment "Unchanged suggestions"): its
 * replacement is exactly the text `head` has on its lines, compared as `suggestedPatchFrom` does:
 * lines are `\n`-separated, a `\r` stays in its line, the file's final newline is not part of the
 * replacement, and `''` is no lines, so it equals no line but an insertion's. `head` is the text of
 * the suggestion's file at the head it was written against. Lines past the file's end are not
 * unchanged: that is a range to refuse. Pure.
 */
export function isUraSuggestionUnchanged(head: string, suggestion: UraSuggestionRange): boolean {
  const patch = suggestedPatchFrom(head, suggestion);
  return !patch.ok && patch.error.kind === 'unchanged';
}
