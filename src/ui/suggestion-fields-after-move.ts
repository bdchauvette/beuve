import type { SuggestionFieldView } from './suggestion-field-view.ts';

/**
 * How the reviewer moves one suggestion field (ADR 0162 amendment "Header strip and reordering"):
 * a step up or down from its handle (⌥↑/⌥↓), or a drop before or after another field.
 */
export type SuggestionFieldMove =
  | { readonly kind: 'step'; readonly key: string; readonly step: 1 | -1 }
  | {
      readonly kind: 'beside';
      readonly key: string;
      readonly targetKey: string;
      readonly side: 'before' | 'after';
    };

/** What a move needs of a field: its key. */
type Keyed = Pick<SuggestionFieldView, 'key'>;

/**
 * `fields` after `move`, the other fields keeping their order: a step past either end, a drop on
 * the field itself, or a key that isn't in `fields` leaves them as they are. The fields are the
 * same objects, so each keeps its id, its lines and its editor. Pure.
 */
export function suggestionFieldsAfterMove<Field extends Keyed>(
  fields: readonly Field[],
  move: SuggestionFieldMove,
): Field[] {
  const from = fields.findIndex((field) => field.key === move.key);
  const moved = fields[from];
  if (moved === undefined) {
    return [...fields];
  }
  const rest = fields.filter((field) => field.key !== move.key);
  const at = landingIndex(rest, { move, from });
  if (at === undefined) {
    return [...fields];
  }
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/** Where a move starts: the move and the moved field's index. */
interface MoveStart {
  readonly move: SuggestionFieldMove;
  readonly from: number;
}

/** The moved field's index among the `rest`, or `undefined` when it has nowhere to go. */
function landingIndex(rest: readonly Keyed[], { move, from }: MoveStart): number | undefined {
  if (move.kind === 'step') {
    const at = from + move.step;
    if (at < 0 || at > rest.length) {
      return undefined;
    }
    return at;
  }
  const target = rest.findIndex((field) => field.key === move.targetKey);
  if (target === -1) {
    return undefined;
  }
  if (move.side === 'after') {
    return target + 1;
  }
  return target;
}
