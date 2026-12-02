import { revealFormatControls } from '#x/text/reveal-format-controls.ts';

import type { SuggestionLines } from './suggestion-field-view.ts';

/** What a suggestion field shows in its header strip, and the accessible names of its parts. */
export interface SuggestionLinesLabels {
  /** `src/a.ts:L10–12`, raw: render it with `pathText`. */
  readonly heading: string;
  /** "Suggestion for src/a.ts, lines 10 to 12", with format controls revealed (ADR 0082). */
  readonly name: string;
  /** The name inside a sentence: "suggestion for src/a.ts, lines 10 to 12" ("Remove …", "Move …"). */
  readonly phrase: string;
}

/**
 * The labels of a suggestion field over `lines` (ADR 0162): `path:Lstart–end` (`path:L7` for one
 * line, `path:L7 (insert before)` for an insertion before line 7) and its spoken form. Pure.
 */
export function describeSuggestionLines(lines: SuggestionLines): SuggestionLinesLabels {
  const { heading, spoken } = placeOf(lines);
  return { heading, name: `Suggestion for ${spoken}`, phrase: `suggestion for ${spoken}` };
}

/** A field's heading, and its path and lines in words. */
interface SuggestionPlace {
  readonly heading: string;
  readonly spoken: string;
}

function placeOf({ path, startLine, endLine }: SuggestionLines): SuggestionPlace {
  const start = String(startLine);
  const end = String(endLine);
  const spokenPath = revealFormatControls(path);
  if (endLine === startLine - 1) {
    return {
      heading: `${path}:L${start} (insert before)`,
      spoken: `${spokenPath}, new lines before line ${start}`,
    };
  }
  if (startLine === endLine) {
    return { heading: `${path}:L${start}`, spoken: `${spokenPath}, line ${start}` };
  }
  return { heading: `${path}:L${start}–${end}`, spoken: `${spokenPath}, lines ${start} to ${end}` };
}
