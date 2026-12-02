/** A suggestion field's text, and what its lines hold at the note's head. */
export interface SuggestionTextAtHead {
  /** The field's text: lines `\n`-separated, a `\r` kept in its line, no final newline. */
  readonly text: string;
  /** The text of the field's lines at the head, as `linesTextFrom` gives it. */
  readonly head: string;
  /** How many lines the field covers: `0` for an insertion. */
  readonly lineCount: number;
}

/**
 * Whether a suggestion field's text is exactly its lines at the head, so saving it would change
 * nothing (ADR 0162, amendment "Unchanged suggestions"). Compared as main does: `''` is no lines,
 * so it equals only an insertion's, and one empty line is not no lines; otherwise the texts must be
 * equal, `\r` included. Cheap enough to run on every edit. Pure.
 */
export function isSuggestionUnchanged({ text, head, lineCount }: SuggestionTextAtHead): boolean {
  if (text === '' || lineCount === 0) {
    return text === '' && lineCount === 0;
  }
  return text === head;
}
