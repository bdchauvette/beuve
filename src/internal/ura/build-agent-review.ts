import { countUraSeverities } from './count-ura-severities.ts';
import type { UraCounts } from './count-ura-severities.ts';
import type {
  OutdatedReason,
  UraArtifact,
  UraEntry,
  UraPlacedSuggestion,
  UraVerdict,
} from './ura-artifact.ts';
import type { UraAnchor, UraItem, UraOrigin } from './ura-item.ts';
import type { UraSeverity } from './ura-severities.ts';

/** Identifies the schema of {@link AgentReview} and its XML form. */
export type AgentReviewSchema = 'beuve.ura/2';

/** A location on the head side: lines are 1-based and inclusive. */
export type AgentReviewAnchor =
  | {
      readonly kind: 'lines';
      readonly path: string;
      readonly startLine: number;
      readonly endLine: number;
    }
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'change' };

export type AgentReviewOrigin =
  | { readonly kind: 'human' }
  | {
      readonly kind: 'chat-answer';
      readonly messageId: string;
      readonly finding?: number;
      readonly proposal?: number;
      /** Only with `finding`: the model's 0–1 confidence in it, when beuve kept it (ADR 0143). */
      readonly confidence?: number;
    };

export interface AgentReviewItem {
  readonly id: string;
  /** The Conventional Comments label (ADR 0131). */
  readonly severity: UraSeverity;
  /** The `(blocking)` decoration: the author must resolve the item before merging. */
  readonly blocking: boolean;
  readonly origin: AgentReviewOrigin;
  /** Where the item applies on `change.headSha`; absent when it is outdated. */
  readonly anchor?: AgentReviewAnchor;
  /** Present when the item no longer maps onto the head; its patch then refers to the older head. */
  readonly outdated?: {
    readonly reason: OutdatedReason;
    readonly writtenAgainstSha: string;
    readonly originalAnchor: AgentReviewAnchor;
  };
  readonly title: string;
  /** Markdown. */
  readonly body: string;
  /** The replacements the reviewer suggests, in their order, each placed on its own (ADR 0162). */
  readonly suggestions: readonly AgentReviewSuggestion[];
}

/** Lines of a file: 1-based and inclusive; `endLine` is `startLine - 1` for an insertion. */
export interface AgentReviewLines {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
}

/**
 * A replacement of lines, on any path, inside or outside the change. Its lines are on
 * `change.headSha`, absent when it is outdated; it is never dropped.
 */
export interface AgentReviewSuggestion extends Partial<AgentReviewLines> {
  /** Present instead of the lines when they no longer map onto the head. */
  readonly outdated?: {
    readonly reason: OutdatedReason;
    readonly writtenAgainstSha: string;
  } & AgentReviewLines;
  /** The new lines, `\n`-joined, without a final newline; `''` deletes the lines. */
  readonly replacement: string;
  /**
   * The unified diff of the replacement, derived from the file at `patchAgainstSha`, the head the
   * note was written against; absent when the file couldn't be read. A suggestion that changes
   * nothing is not exported.
   */
  readonly patch?: string;
  readonly patchAgainstSha?: string;
}

/**
 * The structured review an agent acts on: plain JSON data, no instructions; optional keys are
 * omitted rather than `null`. Items are in the reviewer's order.
 */
export interface AgentReview {
  readonly schema: AgentReviewSchema;
  readonly change: {
    readonly repository:
      | {
          readonly kind: 'local';
          readonly path: string;
          readonly baseRef: string;
          readonly headRef: string;
        }
      | {
          readonly kind: 'github-pull-request';
          readonly path: string;
          readonly baseRef: string;
          readonly owner: string;
          readonly repo: string;
          readonly number: number;
        }
      | {
          /** A branch followed without a pull request (ADR 0112). */
          readonly kind: 'remote-branch';
          readonly path: string;
          readonly baseRef: string;
          readonly host: string;
          readonly owner: string;
          readonly repo: string;
          readonly branch: string;
        };
    readonly scope: 'full' | 'interdiff';
    /** The fork point the review was diffed against. */
    readonly baseSha: string;
    readonly headSha: string;
    /** For interdiffs, the previously reviewed head. */
    readonly fromHeadSha?: string;
  };
  readonly verdict: UraVerdict;
  readonly verdictSource: 'derived' | 'chosen';
  /** The reviewer's own words on the whole review, Markdown; absent when they wrote none. */
  readonly summary?: string;
  /** Items per label, and how many of them are blocking. */
  readonly counts: Readonly<UraCounts>;
  readonly items: readonly AgentReviewItem[];
}

/** What an export adds to the artifact: the review summary the reviewer typed for posting. */
export interface AgentReviewOptions {
  /** Left out when blank; otherwise trimmed, as the GitHub review body takes it. */
  readonly summary?: string;
}

/** The JSON form of an artifact for agents. Pure and deterministic. */
export function buildAgentReview(
  artifact: UraArtifact,
  options: AgentReviewOptions = {},
): AgentReview {
  const { summary } = artifact;
  const written = options.summary?.trim() ?? '';
  const { change } = summary;
  return {
    schema: 'beuve.ura/2',
    change: {
      repository: repositoryFrom(change),
      scope: summary.scope.kind,
      baseSha: summary.baseSha,
      headSha: summary.headSha,
      ...(summary.scope.kind === 'interdiff' && { fromHeadSha: summary.scope.fromHeadSha }),
    },
    verdict: artifact.verdict.value,
    verdictSource: artifact.verdict.source,
    ...(written !== '' && { summary: written }),
    counts: countUraSeverities(artifact.entries),
    items: artifact.entries.map((entry) => itemFrom(entry)),
  };
}

function itemFrom({ item, placement, suggestions }: UraEntry): AgentReviewItem {
  return {
    id: item.id,
    severity: item.severity,
    blocking: item.blocking,
    origin: originFrom(item.origin),
    ...placementFrom({ item, placement }),
    title: item.title,
    body: item.body,
    suggestions: suggestions.map((placed) => suggestionFrom(item, placed)),
  };
}

function suggestionFrom(
  item: UraItem,
  { suggestion, placement, patch }: UraPlacedSuggestion,
): AgentReviewSuggestion {
  const derived = {
    replacement: suggestion.replacement,
    ...(patch !== undefined && { patch, patchAgainstSha: item.headSha }),
  };
  if (placement.kind === 'current') {
    const { path, startLine, endLine } = placement.suggestion;
    return { path, startLine, endLine, ...derived };
  }
  const { path, startLine, endLine } = suggestion;
  return {
    outdated: {
      reason: placement.reason,
      writtenAgainstSha: item.headSha,
      path,
      startLine,
      endLine,
    },
    ...derived,
  };
}

function repositoryFrom(
  change: UraArtifact['summary']['change'],
): AgentReview['change']['repository'] {
  if (change.kind === 'local') {
    return {
      kind: 'local',
      path: change.repoPath,
      baseRef: change.baseRef,
      headRef: change.headRef,
    };
  }
  if (change.kind === 'remote-branch') {
    return {
      kind: 'remote-branch',
      path: change.repoPath,
      baseRef: change.baseRef,
      host: change.host,
      owner: change.owner,
      repo: change.repo,
      branch: change.branch,
    };
  }
  return {
    kind: 'github-pull-request',
    path: change.repoPath,
    baseRef: change.baseRef,
    owner: change.owner,
    repo: change.repo,
    number: change.number,
  };
}

/** Where a current item sits, or what an outdated one was written against. */
function placementFrom({
  item,
  placement,
}: Pick<UraEntry, 'item' | 'placement'>): Pick<AgentReviewItem, 'anchor' | 'outdated'> {
  if (placement.kind === 'current') {
    return { anchor: anchorFrom(placement.anchor) };
  }
  return {
    outdated: {
      reason: placement.reason,
      writtenAgainstSha: item.headSha,
      originalAnchor: anchorFrom(item.anchor),
    },
  };
}

function anchorFrom(anchor: UraAnchor): AgentReviewAnchor {
  switch (anchor.kind) {
    case 'lines': {
      const { path, startLine, endLine } = anchor;
      return { kind: 'lines', path, startLine, endLine };
    }
    case 'file': {
      return { kind: 'file', path: anchor.path };
    }
    case 'change': {
      return { kind: 'change' };
    }
  }
}

function originFrom(origin: UraOrigin): AgentReviewOrigin {
  switch (origin.kind) {
    case 'human': {
      return { kind: 'human' };
    }
    case 'chat-answer': {
      return {
        kind: 'chat-answer',
        messageId: origin.messageId,
        ...(origin.finding !== undefined && { finding: origin.finding }),
        ...(origin.proposal !== undefined && { proposal: origin.proposal }),
        ...(origin.confidence !== undefined && { confidence: origin.confidence }),
      };
    }
  }
}
