import type { DatabaseSync } from 'node:sqlite';

import type {
  CreateUraItemRequest,
  ExportUraRequest,
  IpcResult,
  ListUraItemsRequest,
  ReorderUraItemsRequest,
  SetUraVerdictRequest,
  StageNoteProposalRequest,
  StageReviewFindingRequest,
  DeleteUraItemsRequest,
  EditUraItemsRequest,
  RestoreUraItemsRequest,
  UpdateUraItemRequest,
  UraExportView,
  UraItemView,
  UraSavedItemView,
  UraListView,
  UraDeletedView,
  UraItemsChange,
  UraItemsEditedView,
  UraOrderView,
  UraPlacementView,
  UraRestoredView,
  UraSuggestionPlacementView,
  UraStagedView,
  UraVerdictStateView,
  UraVerdictView,
} from '#contract/ipc-contract.ts';
import type { GitRepository } from '#internal/git/open-repository.ts';
import { resolveRevision } from '#internal/git/resolve-revision.ts';
import type { ChatMessage, ChatMessageId } from '#internal/chat/chat-message.ts';
import type { ChatFinding } from '#internal/chat/chat-review.ts';
import { findChatMessage } from '#internal/chat/find-chat-message.ts';
import { compileUraArtifact } from '#internal/ura/compile-ura-artifact.ts';
import { createUraItem } from '#internal/ura/create-ura-item.ts';
import { deriveUraVerdict } from '#internal/ura/derive-ura-verdict.ts';
import { deleteUraItem } from '#internal/ura/delete-ura-item.ts';
import { editUraItem } from '#internal/ura/edit-ura-item.ts';
import { findUraItem } from '#internal/ura/find-ura-item.ts';
import { findUraItemByOrigin } from '#internal/ura/find-ura-item-by-origin.ts';
import { insertUraItem } from '#internal/ura/insert-ura-item.ts';
import type { LineMapping } from '#internal/ura/line-mapping.ts';
import { listUraItems } from '#internal/ura/list-ura-items.ts';
import { listUraPostings } from '#internal/ura/list-ura-postings.ts';
import { reanchorUraAnchor } from '#internal/ura/reanchor-ura-anchor.ts';
import { reanchorUraSuggestion } from '#internal/ura/reanchor-ura-suggestion.ts';
import { recordUraPostings } from '#internal/ura/record-ura-postings.ts';
import { readVerdictChoice } from '#internal/ura/read-verdict-choice.ts';
import { reorderUraItems } from '#internal/ura/reorder-ura-items.ts';
import { settleVerdictChoice } from '#internal/ura/settle-verdict-choice.ts';
import { stageNoteProposal } from '#internal/ura/stage-note-proposal.ts';
import { stageReviewFinding } from '#internal/ura/stage-review-finding.ts';
import { markUraItemAddressed } from '#internal/ura/mark-ura-item-addressed.ts';
import { reopenUraItem } from '#internal/ura/reopen-ura-item.ts';
import { withdrawUraItem } from '#internal/ura/withdraw-ura-item.ts';
import { updateUraItem } from '#internal/ura/update-ura-item.ts';
import { writeVerdictChoice } from '#internal/ura/write-verdict-choice.ts';
import type { UraArtifact, UraSummary } from '#internal/ura/ura-artifact.ts';
import type { UraHeadTexts } from '#internal/ura/compile-ura-artifact.ts';
import type {
  CommitSha,
  SessionId,
  UraDeps,
  UraItem,
  UraItemError,
  UraItemId,
  UraStoreError,
} from '#internal/ura/ura-item.ts';
import type { UraPosting } from '#internal/ura/ura-posting.ts';
import type { UraVerdictChoice } from '#internal/ura/ura-verdict-choice.ts';
import { LruCache } from '#x/collections/lru-cache.ts';
import { withResultTransaction } from '#sqlite/with-result-transaction.ts';
import { err } from '#x/result/err.ts';
import { ok } from '#x/result/ok.ts';
import type { Result } from '#x/result/result.ts';

import { gitFailure } from '../sessions/git-failure.ts';
import { loadReviewDiff } from '../sessions/load-review-diff.ts';
import { loadSession } from '../sessions/load-session.ts';
import { refreshSession } from '../sessions/refresh-session.ts';
import type { SessionContext } from '../sessions/session-context.ts';

import { noteLabelFrom } from '../chat/note-label-from.ts';

import { buildLineMapping } from './build-line-mapping.ts';
import { checkSuggestionRanges } from './check-suggestion-ranges.ts';
import { readSuggestionTexts } from './read-suggestion-texts.ts';
import { renderUraExport } from './render-ura-export.ts';
import { uraItemViewFrom } from './ura-item-view-from.ts';
import { withoutUnchangedSuggestions } from './without-unchanged-suggestions.ts';
import { uraSummaryFrom } from './ura-summary-from.ts';
import { verdictNoticeFrom } from './verdict-notice-from.ts';
import { uraFailure } from './ura-failure.ts';

/** The notes list (Zone 3) as the renderer reaches it (ADR 0023, 0027). */
export interface UraServices {
  readonly list: (request: ListUraItemsRequest) => Promise<IpcResult<UraListView>>;
  /** Stages a note, leaving out suggestions that change nothing (ADR 0162). */
  readonly create: (request: CreateUraItemRequest) => Promise<IpcResult<UraSavedItemView>>;
  /** Edits a note; new suggestions that change nothing are left out as on create. */
  readonly update: (request: UpdateUraItemRequest) => Promise<IpcResult<UraSavedItemView>>;
  readonly reorder: (request: ReorderUraItemsRequest) => IpcResult<UraOrderView>;
  /** One change to several items of a session, all or none (ADR 0144). */
  readonly editMany: (request: EditUraItemsRequest) => Promise<IpcResult<UraItemsEditedView>>;
  /** Deletes items of any status, keeping them in memory for {@link UraServices.restore}. */
  readonly delete: (request: DeleteUraItemsRequest) => IpcResult<UraDeletedView>;
  /** Puts a recent deletion's items back where they were; an older one is `not-found`. */
  readonly restore: (request: RestoreUraItemsRequest) => IpcResult<UraRestoredView>;
  /** Stages a `/review` finding from its stored answer (ADR 0055); again returns its item. */
  readonly stageReviewFinding: (
    request: StageReviewFindingRequest,
  ) => Promise<IpcResult<UraStagedView>>;
  /** Stages a note an answer proposed, from its stored answer (ADR 0132); again returns its item. */
  readonly stageNoteProposal: (
    request: StageNoteProposalRequest,
  ) => Promise<IpcResult<UraStagedView>>;
  readonly setVerdict: (request: SetUraVerdictRequest) => IpcResult<UraVerdictStateView>;
  readonly export: (request: ExportUraRequest) => Promise<IpcResult<UraExportView>>;
  /**
   * The artifact with the chosen verdict (or `verdict`), for exporters main runs itself, such as
   * posting to GitHub (ADR 0039). `headSha` is the head the caller checked (ADR 0078): the
   * artifact is compiled at it, without reading the session's head again.
   */
  readonly compileArtifact: (
    sessionId: string,
    options: CompileArtifactOptions,
  ) => Promise<IpcResult<UraArtifact>>;
  /** The session's postings, so a review isn't posted twice. */
  readonly listPostings: (sessionId: string) => readonly UraPosting[];
  /** Records that a posted review carried these items, and announces the change. */
  readonly recordPostings: (sessionId: string, postings: readonly UraPosting[]) => void;
  /** Tells listeners a session's items moved, because its head did. */
  readonly observeHead: (sessionId: string) => void;
  /** Subscribes to `ura:changed`; returns the unsubscribe function. */
  readonly onChanged: (listener: (sessionId: string) => void) => () => void;
}

/** What {@link UraServices.compileArtifact} compiles at and with. */
export interface CompileArtifactOptions {
  readonly headSha: CommitSha;
  /** The base tip the caller resolved for this operation, so the fork point can't move (ADR 0079). */
  readonly baseTip?: CommitSha;
  readonly verdict?: UraVerdictView;
}

/** How many deletions {@link UraServices.restore} remembers; one deletion may hold many items. */
const deletionCapacity = 20;

/** Deleted items of one session, and its note order from before the deletion. */
interface Deletion {
  readonly sessionId: SessionId;
  readonly items: readonly UraItem[];
  readonly order: readonly UraItemId[];
}

/** Items of one session, found by id, in the order asked for. */
interface SessionItems {
  readonly sessionId: SessionId;
  readonly items: readonly UraItem[];
}

/** A staged item, and whether staging created it or found it already there. */
interface StagedItem {
  readonly item: UraItem;
  readonly created: boolean;
}

/** The head and base tip an export was compiled for, pinned by the caller. */
interface PinnedHead {
  readonly headSha: CommitSha;
  readonly baseTip: CommitSha | undefined;
}

export interface UraServicesOptions {
  readonly context: SessionContext;
  /** Line mappings kept, one per (repository, older head, current head). Defaults to 64. */
  readonly cacheSize?: number;
}

/** Where an item, and each of its suggestions, sits on the session's current head. */
interface ItemPlacements {
  readonly placement: UraPlacementView;
  readonly suggestionPlacements: readonly UraSuggestionPlacementView[];
}

interface Head {
  readonly sessionId: string;
  readonly headSha: CommitSha;
  readonly repository: GitRepository;
}

/**
 * Composes the URA domain with sessions, git and the chat's `/review` answers. Items
 * written against an older head are re-anchored on every read from the git diff between the two
 * heads (cached, since commits never change); nothing about placement is stored. Every change is
 * announced through `onChanged`, whoever made it.
 */
export function createUraServices(options: UraServicesOptions): UraServices {
  type StoreResult<T> = Result<T, UraItemError | UraStoreError>;
  const { context } = options;
  const { db, logger } = context;
  const deps: UraDeps = context.deps;
  const listeners = new Set<(sessionId: string) => void>();
  const mappings = new LruCache<string, Promise<LineMapping | undefined>>(options.cacheSize ?? 64);
  /** The latest deletions of this run, kept so Undo can put their items back in their places. */
  const deletions = new LruCache<string, Deletion>(deletionCapacity);

  /**
   * The session's verdict choice, dropped first if the head moved since it was made or staged
   * blocking notes have made it impossible.
   */
  const settledChoice = (
    sessionId: string,
    headSha: CommitSha,
    items: readonly UraItem[],
  ): UraVerdictChoice => {
    return settleVerdictChoice(db, sessionId as SessionId, {
      headSha,
      isBlockingStaged: items.some((item) => item.status.kind === 'staged' && item.blocking),
    });
  };

  const changed = (sessionId: string): void => {
    const items = listUraItems(db, sessionId as SessionId);
    const session = loadSession(context, sessionId);
    if (items.ok && session.ok) {
      settledChoice(sessionId, session.value.headSha, items.value);
    }
    for (const listener of listeners) {
      try {
        listener(sessionId);
      } catch (error: unknown) {
        logger.warn('ura change listener failed', { error });
      }
    }
  };

  const mappingFor = async (head: Head, fromHeadSha: string): Promise<LineMapping | undefined> => {
    const key = [head.repository.root, fromHeadSha, head.headSha].join('\0');
    const cached = mappings.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const building = buildLineMapping(head.repository, { fromHeadSha, toHeadSha: head.headSha });
    mappings.set(key, building);
    const mapping = await building;
    if (mapping === undefined) {
      mappings.delete(key);
    }
    return mapping;
  };

  const mappingsFor = async (head: Head, items: readonly UraItem[]): Promise<LineMapping[]> => {
    const older = [...new Set(items.map((item) => item.headSha as string))].filter((sha) => {
      return sha !== head.headSha;
    });
    const built = await Promise.all(older.map(async (sha) => mappingFor(head, sha)));
    return built.filter((mapping) => mapping !== undefined);
  };

  const placer = async (
    head: Head,
    items: readonly UraItem[],
  ): Promise<(item: UraItem) => ItemPlacements> => {
    const built = await mappingsFor(head, items);
    const byHead = new Map(
      built.map((mapping) => {
        return [mapping.fromHeadSha, mapping] as const;
      }),
    );
    return (item: UraItem): ItemPlacements => {
      if (item.headSha === head.headSha) {
        return {
          placement: { kind: 'current', anchor: item.anchor },
          suggestionPlacements: item.suggestions.map(({ path, startLine, endLine }) => {
            return { kind: 'current', path, startLine, endLine };
          }),
        };
      }
      const mapping = byHead.get(item.headSha);
      if (mapping === undefined) {
        const outdated = { kind: 'outdated', reason: 'no-line-mapping' } as const;
        return {
          placement: outdated,
          suggestionPlacements: item.suggestions.map(() => outdated),
        };
      }
      return {
        placement: reanchorUraAnchor(item.anchor, mapping.files),
        suggestionPlacements: item.suggestions.map((suggestion): UraSuggestionPlacementView => {
          const moved = reanchorUraSuggestion(suggestion, mapping.files);
          if (moved.kind === 'outdated') {
            return moved;
          }
          const { path, startLine, endLine } = moved.suggestion;
          return { kind: 'current', path, startLine, endLine };
        }),
      };
    };
  };

  const postingsFor = (sessionId: string): readonly UraPosting[] => {
    return listUraPostings(db, sessionId as SessionId);
  };

  const headOf = async (sessionId: string): Promise<IpcResult<Head>> => {
    const loaded = loadSession(context, sessionId);
    if (!loaded.ok) {
      return loaded;
    }
    const refreshed = await refreshSession(context, loaded.value);
    if (refreshed.ok) {
      return ok({
        sessionId: refreshed.value.session.id,
        headSha: refreshed.value.session.headSha,
        repository: refreshed.value.repository,
      });
    }
    return refreshed;
  };

  /**
   * The files the items' suggestions name, to derive their patches from; a read that fails is
   * logged and leaves the patches out rather than failing the list.
   */
  const textsFor = async (head: Head, items: readonly UraItem[]): Promise<UraHeadTexts> => {
    const texts = await readSuggestionTexts(head.repository, items);
    if (texts.ok) {
      return texts.value;
    }
    logger.warn('could not read the files of review suggestions', { error: texts.error });
    return new Map();
  };

  /** Refuses suggestions on lines the item's head doesn't have (ADR 0162). */
  const checkRanges = async (head: Head, item: UraItem): Promise<IpcResult<UraHeadTexts>> => {
    if (item.suggestions.length === 0) {
      return ok(new Map());
    }
    const texts = await readSuggestionTexts(head.repository, [item]);
    if (!texts.ok) {
      return gitFailure(logger, texts.error);
    }
    const checked = checkSuggestionRanges(item, texts.value);
    if (!checked.ok) {
      return checked;
    }
    return ok(texts.value);
  };

  const viewOne = async (item: UraItem): Promise<IpcResult<UraItemView>> => {
    const head = await headOf(item.sessionId);
    if (!head.ok) {
      return head;
    }
    const place = await placer(head.value, [item]);
    return ok(
      uraItemViewFrom(item, {
        ...place(item),
        postings: postingsFor(item.sessionId),
        headTexts: await textsFor(head.value, [item]),
      }),
    );
  };

  /** The items `itemIds` names, which must all exist and share one session. */
  const sessionItemsOf = (itemIds: readonly string[]): IpcResult<SessionItems> => {
    const items: UraItem[] = [];
    const distinct = new Set(itemIds);
    for (const itemId of distinct) {
      const found = findUraItem(db, itemId as UraItemId);
      if (!found.ok) {
        return uraFailure(logger, found.error);
      }
      items.push(found.value);
    }
    const [first] = items;
    if (first === undefined) {
      return err({ code: 'invalid-request', message: 'name at least one review item' });
    }
    if (items.some((item) => item.sessionId !== first.sessionId)) {
      return err({ code: 'refused', message: 'the review items belong to different sessions' });
    }
    return ok({ sessionId: first.sessionId, items });
  };

  const stored = <T>(result: StoreResult<T>): IpcResult<T> => {
    if (result.ok) {
      return result;
    }
    return uraFailure(logger, result.error);
  };

  /** Inserts a promoted or staged item; a repeat returns the existing one, restaged if withdrawn. */
  const stageOnce = (item: UraItem): StoreResult<StagedItem> => {
    const inserted = insertUraItem(db, item);
    if (inserted.ok) {
      return ok({ item, created: true });
    }
    if (inserted.error.kind !== 'duplicate-item' || inserted.error.reason === 'id-taken') {
      return inserted;
    }
    const existing = findUraItemByOrigin(db, item);
    if (!existing.ok) {
      return existing;
    }
    if (existing.value === undefined) {
      return inserted;
    }
    if (existing.value.status.kind !== 'withdrawn') {
      return ok({ item: existing.value, created: false });
    }
    const restaged = reopenUraItem(existing.value, Temporal.Now.instant());
    if (!restaged.ok) {
      return restaged;
    }
    const saved = updateUraItem(db, restaged.value);
    if (saved.ok) {
      return ok({ item: restaged.value, created: false });
    }
    return saved;
  };

  const staged = async (result: IpcResult<StagedItem>): Promise<IpcResult<UraStagedView>> => {
    if (!result.ok) {
      return result;
    }
    changed(result.value.item.sessionId);
    const view = await viewOne(result.value.item);
    if (view.ok) {
      return ok({ item: view.value, created: result.value.created });
    }
    return view;
  };

  /**
   * A choice made at `headSha`, read without settling it: a head pinned by the caller may already
   * be an older one, and settling against it would drop a choice made at the newer head.
   */
  const choiceAt = (
    sessionId: string,
    headSha: CommitSha,
    items: readonly UraItem[],
  ): UraVerdictView | undefined => {
    const { chosen, headSha: chosenAt } = readVerdictChoice(db, sessionId);
    const isBlocked =
      chosen === 'approve' && items.some((item) => item.status.kind === 'staged' && item.blocking);
    if (chosenAt === headSha && !isBlocked) {
      return chosen;
    }
    return undefined;
  };

  const compile = async (
    sessionId: string,
    verdict: ExportUraRequest['verdict'],
    pinned?: PinnedHead,
  ): Promise<IpcResult<UraArtifact>> => {
    const pinnedHeadSha = pinned?.headSha;
    const diff = await loadReviewDiff(context, sessionId, {
      ...(pinnedHeadSha !== undefined && { headSha: pinnedHeadSha }),
      ...(pinned?.baseTip !== undefined && { baseTip: pinned.baseTip }),
    });
    if (!diff.ok) {
      return diff;
    }
    const { refreshed } = diff.value;
    const summary = uraSummaryFrom(diff.value);
    const items = listUraItems(db, summary.sessionId);
    if (!items.ok) {
      return uraFailure(logger, items.error);
    }
    const head: Head = {
      sessionId: summary.sessionId,
      headSha: summary.headSha,
      repository: refreshed.repository,
    };
    const live = items.value.filter((item) => item.status.kind === 'staged');
    const chosen = verdict ?? storedChoice(summary, pinnedHeadSha, items.value);
    const artifact = compileUraArtifact({
      summary,
      items: items.value,
      lineMappings: await mappingsFor(head, live),
      headTexts: await textsFor(head, live),
      ...(chosen !== undefined && { verdict: chosen }),
    });
    if (artifact.ok) {
      return artifact;
    }
    return uraFailure(logger, artifact.error);
  };

  /** The reviewer's stored choice: settled at the live head, or as made at a pinned one. */
  const storedChoice = (
    summary: UraSummary,
    pinnedHeadSha: CommitSha | undefined,
    items: readonly UraItem[],
  ): UraVerdictView | undefined => {
    if (pinnedHeadSha === undefined) {
      return settledChoice(summary.sessionId, summary.headSha, items).chosen;
    }
    return choiceAt(summary.sessionId, pinnedHeadSha, items);
  };

  /** A stored chat message to stage from, or why there is none. */
  const storedAnswer = (messageId: string): IpcResult<ChatMessage> => {
    const message = findChatMessage(db, messageId as ChatMessageId);
    if (message.ok) {
      return message;
    }
    if (message.error.kind === 'message-not-found') {
      return err({ code: 'not-found', message: 'no such answer' });
    }
    return err({ code: 'internal', message: 'stored chat data is corrupt' });
  };

  const stagedOrFailure = (item: Result<UraItem, UraItemError>): IpcResult<StagedItem> => {
    if (item.ok) {
      return stored(stageOnce(item.value));
    }
    return uraFailure(logger, item.error);
  };

  const verdictState = (
    sessionId: string,
    headSha: CommitSha,
    items: readonly UraItem[],
  ): Omit<UraVerdictStateView, 'sessionId'> => {
    const choice = settledChoice(sessionId, headSha, items);
    return {
      derivedVerdict: deriveStagedVerdict(items),
      ...(choice.chosen !== undefined && { chosenVerdict: choice.chosen }),
      ...(choice.cleared !== undefined && { verdictNotice: verdictNoticeFrom(choice.cleared) }),
    };
  };

  return {
    list: async ({ sessionId }): Promise<IpcResult<UraListView>> => {
      const head = await headOf(sessionId);
      if (!head.ok) {
        return head;
      }
      const items = listUraItems(db, head.value.sessionId as SessionId);
      if (!items.ok) {
        return uraFailure(logger, items.error);
      }
      const place = await placer(head.value, items.value);
      const postings = postingsFor(head.value.sessionId);
      const headTexts = await textsFor(head.value, items.value);
      const views = items.value.map((item) => {
        return uraItemViewFrom(item, {
          ...place(item),
          postings,
          headTexts,
        });
      });
      return ok({
        sessionId: head.value.sessionId,
        headSha: head.value.headSha,
        items: views,
        ...verdictState(head.value.sessionId, head.value.headSha, items.value),
      });
    },

    create: async (request): Promise<IpcResult<UraSavedItemView>> => {
      const head = await headOf(request.sessionId);
      if (!head.ok) {
        return head;
      }
      let headSha = head.value.headSha;
      if (request.headSha !== undefined && request.headSha !== headSha) {
        const written = await resolveRevision(head.value.repository, request.headSha);
        if (!written.ok || written.value !== request.headSha) {
          return err({ code: 'not-found', message: `no such commit: ${request.headSha}` });
        }
        headSha = written.value;
      }
      const item = createUraItem(
        {
          sessionId: head.value.sessionId as SessionId,
          headSha: headSha,
          anchor: request.anchor,
          severity: request.severity,
          blocking: request.blocking ?? false,
          origin: { kind: 'human' },
          title: request.title,
          body: request.body,
          ...(request.suggestions !== undefined && { suggestions: request.suggestions }),
        },
        deps,
      );
      if (!item.ok) {
        return uraFailure(logger, item.error);
      }
      const headTexts = await checkRanges(head.value, item.value);
      if (!headTexts.ok) {
        return headTexts;
      }
      const kept = withoutUnchangedSuggestions(item.value, headTexts.value);
      if (!kept.ok) {
        return kept;
      }
      const saving = kept.value.item;
      const inserted = insertUraItem(db, saving);
      if (!inserted.ok) {
        return uraFailure(logger, inserted.error);
      }
      changed(saving.sessionId);
      const place = await placer(head.value, [saving]);
      const view = uraItemViewFrom(saving, { ...place(saving), headTexts: headTexts.value });
      return ok(savedView(view, kept.value.leftOut));
    },

    update: async ({ itemId, ...edit }): Promise<IpcResult<UraSavedItemView>> => {
      const found = findUraItem(db, itemId as UraItemId);
      if (!found.ok) {
        return uraFailure(logger, found.error);
      }
      const edited = editUraItem(found.value, edit, { now: Temporal.Now.instant(), deps });
      if (!edited.ok) {
        return uraFailure(logger, edited.error);
      }
      let saving = edited.value;
      let leftOut = 0;
      if (edit.suggestions !== undefined) {
        const head = await headOf(edited.value.sessionId);
        if (!head.ok) {
          return head;
        }
        const checked = await checkRanges(head.value, edited.value);
        if (!checked.ok) {
          return checked;
        }
        const kept = withoutUnchangedSuggestions(edited.value, checked.value);
        if (!kept.ok) {
          return kept;
        }
        ({ item: saving, leftOut } = kept.value);
      }
      const saved = updateUraItem(db, saving);
      if (!saved.ok) {
        return uraFailure(logger, saved.error);
      }
      changed(saving.sessionId);
      const view = await viewOne(saving);
      if (!view.ok) {
        return view;
      }
      return ok(savedView(view.value, leftOut));
    },

    editMany: async ({ itemIds, change }): Promise<IpcResult<UraItemsEditedView>> => {
      const found = sessionItemsOf(itemIds);
      if (!found.ok) {
        return found;
      }
      const { sessionId, items } = found.value;
      let atSha: CommitSha | undefined;
      if (change.kind === 'mark-addressed') {
        const head = await headOf(sessionId);
        if (!head.ok) {
          return head;
        }
        atSha = head.value.headSha;
      }
      const now = Temporal.Now.instant();
      const edited: UraItem[] = [];
      for (const item of items) {
        const next = changedItem(item, { change, atSha, now, deps });
        if (!next.ok) {
          return uraFailure(logger, next.error);
        }
        if (next.value !== undefined) {
          edited.push(next.value);
        }
      }
      const saved = withResultTransaction(db, (): Result<void, UraStoreError> => {
        for (const item of edited) {
          const updated = updateUraItem(db, item);
          if (!updated.ok) {
            return updated;
          }
        }
        return ok(undefined);
      });
      if (!saved.ok) {
        return uraFailure(logger, saved.error);
      }
      if (edited.length > 0) {
        changed(sessionId);
      }
      return ok({ sessionId, itemIds: edited.map((item) => item.id) });
    },

    delete: ({ itemIds }): IpcResult<UraDeletedView> => {
      const found = sessionItemsOf(itemIds);
      if (!found.ok) {
        return found;
      }
      const { sessionId, items } = found.value;
      const listed = listUraItems(db, sessionId);
      if (!listed.ok) {
        return uraFailure(logger, listed.error);
      }
      const deleted = withResultTransaction(db, (): Result<void, UraStoreError> => {
        for (const item of items) {
          const removed = deleteUraItem(db, item.id);
          if (!removed.ok) {
            return removed;
          }
        }
        return ok(undefined);
      });
      if (!deleted.ok) {
        return uraFailure(logger, deleted.error);
      }
      const deletionId = deps.newId();
      deletions.set(deletionId, {
        sessionId,
        items,
        order: listed.value.map((entry) => entry.id),
      });
      changed(sessionId);
      return ok({ deletionId, sessionId, itemIds: items.map((item) => item.id) });
    },

    restore: ({ deletionId }): IpcResult<UraRestoredView> => {
      const kept = deletions.get(deletionId);
      if (kept === undefined) {
        return err({ code: 'not-found', message: 'that deletion can no longer be undone' });
      }
      const restored = withResultTransaction(db, (): Result<void, UraStoreError> => {
        for (const item of kept.items) {
          const inserted = insertUraItem(db, item);
          if (!inserted.ok) {
            return inserted;
          }
        }
        putBackInOrder(db, kept);
        return ok(undefined);
      });
      if (!restored.ok) {
        return uraFailure(logger, restored.error);
      }
      deletions.delete(deletionId);
      changed(kept.sessionId);
      return ok({ sessionId: kept.sessionId, itemIds: kept.items.map((item) => item.id) });
    },

    reorder: ({ sessionId, itemIds }): IpcResult<UraOrderView> => {
      const reordered = reorderUraItems(db, sessionId as SessionId, itemIds as UraItemId[]);
      if (!reordered.ok) {
        return uraFailure(logger, reordered.error);
      }
      changed(sessionId);
      return ok({ sessionId, itemIds });
    },

    stageReviewFinding: async ({
      messageId,
      finding,
      severity,
    }): Promise<IpcResult<UraStagedView>> => {
      const message = storedAnswer(messageId);
      if (!message.ok) {
        return message;
      }
      const answer = message.value;
      let found: ChatFinding | undefined;
      if (answer.role === 'assistant') {
        found = answer.review?.findings[finding];
      }
      if (found === undefined) {
        return err({ code: 'not-found', message: 'that answer has no such review finding' });
      }
      const item = stageReviewFinding(
        found,
        { sessionId: answer.sessionId, headSha: answer.headSha, messageId, finding },
        { deps, severity },
      );
      return staged(stagedOrFailure(item));
    },

    stageNoteProposal: async ({
      messageId,
      proposal,
      severity,
    }): Promise<IpcResult<UraStagedView>> => {
      const message = storedAnswer(messageId);
      if (!message.ok) {
        return message;
      }
      const answer = message.value;
      const part = answer.parts.find((candidate) => {
        return candidate.kind === 'proposal' && candidate.proposal === proposal;
      });
      if (answer.role !== 'assistant' || part?.kind !== 'proposal') {
        return err({ code: 'not-found', message: 'that answer proposed no such note' });
      }
      const label = noteLabelFrom(part.note.label);
      if (label === undefined) {
        return err({ code: 'unsupported', message: 'that note’s label is no longer a note label' });
      }
      const item = stageNoteProposal(
        { ...part.note, label },
        { sessionId: answer.sessionId, headSha: answer.headSha, messageId, proposal },
        { deps, severity },
      );
      return staged(stagedOrFailure(item));
    },

    setVerdict: ({ sessionId, verdict, expectedHeadSha }): IpcResult<UraVerdictStateView> => {
      const loaded = loadSession(context, sessionId);
      if (!loaded.ok) {
        return loaded;
      }
      if (loaded.value.headSha !== expectedHeadSha) {
        return err({
          code: 'stale-review',
          message: 'new commits arrived since this review was loaded; review them first',
        });
      }
      const items = listUraItems(db, loaded.value.id);
      if (!items.ok) {
        return uraFailure(logger, items.error);
      }
      const blocking = items.value
        .filter((item) => item.status.kind === 'staged' && item.blocking)
        .map((item) => item.id);
      if (verdict === 'approve' && blocking.length > 0) {
        return uraFailure(logger, { kind: 'approve-over-blocking', itemIds: blocking });
      }
      const derived = deriveStagedVerdict(items.value);
      let choice: UraVerdictChoice = {};
      if (verdict !== undefined && verdict !== derived) {
        choice = { chosen: verdict, headSha: expectedHeadSha };
      }
      const written = writeVerdictChoice(db, loaded.value.id, choice);
      if (!written.ok) {
        return uraFailure(logger, written.error);
      }
      changed(sessionId);
      return ok({ sessionId, ...verdictState(sessionId, loaded.value.headSha, items.value) });
    },

    export: async ({ sessionId, target, verdict, summary }): Promise<IpcResult<UraExportView>> => {
      const artifact = await compile(sessionId, verdict);
      if (artifact.ok) {
        return ok(
          renderUraExport(artifact.value, { target, ...(summary !== undefined && { summary }) }),
        );
      }
      return artifact;
    },

    compileArtifact: async (
      sessionId,
      { headSha, baseTip, verdict },
    ): Promise<IpcResult<UraArtifact>> => {
      return compile(sessionId, verdict, { headSha, baseTip });
    },

    listPostings: (sessionId): readonly UraPosting[] => {
      return listUraPostings(db, sessionId as SessionId);
    },

    recordPostings: (sessionId, postings): void => {
      recordUraPostings(db, postings);
      changed(sessionId);
    },

    observeHead: changed,

    onChanged: (listener): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

/** One item's share of an `ura:edit-many`: the change, the head marking addressed records, and when. */
interface ItemChange {
  readonly change: UraItemsChange;
  readonly atSha: CommitSha | undefined;
  readonly now: Temporal.Instant;
  readonly deps: UraDeps;
}

/** The item after the change, or `undefined` when it is in the asked-for state already. */
function changedItem(
  item: UraItem,
  { change, atSha, now, deps }: ItemChange,
): Result<UraItem | undefined, UraItemError> {
  switch (change.kind) {
    case 'withdraw': {
      if (item.status.kind === 'withdrawn') {
        return ok(undefined);
      }
      return withdrawUraItem(item, now);
    }
    case 'mark-addressed': {
      if (atSha === undefined || item.status.kind === 'addressed') {
        return ok(undefined);
      }
      return markUraItemAddressed(item, { atSha, by: 'reviewer', now });
    }
    case 'reopen': {
      if (item.status.kind === 'staged') {
        return ok(undefined);
      }
      return reopenUraItem(item, now);
    }
    case 'severity': {
      if (item.severity === change.severity) {
        return ok(undefined);
      }
      return editUraItem(item, { severity: change.severity }, { now, deps });
    }
    case 'blocking': {
      if (item.blocking === change.blocking) {
        return ok(undefined);
      }
      return editUraItem(item, { blocking: change.blocking }, { now, deps });
    }
  }
}

/**
 * Moves just-restored items (appended last) back to where they were: the old order, minus items
 * deleted since, with items added since after them. A refused order leaves them last.
 */
function putBackInOrder(db: DatabaseSync, { sessionId, order }: Deletion): void {
  const current = listUraItems(db, sessionId);
  if (!current.ok) {
    return;
  }
  const present = new Set(current.value.map((entry) => entry.id));
  const wanted = order.filter((id) => present.has(id));
  const placed = new Set(wanted);
  const added = current.value.map((entry) => entry.id).filter((id) => !placed.has(id));
  reorderUraItems(db, sessionId, [...wanted, ...added]);
}

function deriveStagedVerdict(items: readonly UraItem[]): UraVerdictView {
  return deriveUraVerdict(items.filter((item) => item.status.kind === 'staged'));
}

/** A saved note's view, with how many unchanged suggestions saving left out when it left any. */
function savedView(view: UraItemView, leftOut: number): UraSavedItemView {
  if (leftOut === 0) {
    return view;
  }
  return { ...view, unchangedLeftOut: leftOut };
}
