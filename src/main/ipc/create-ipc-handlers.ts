import { z } from 'zod';

import { err } from '#x/result/err.ts';
import { ok } from '#x/result/ok.ts';
import type { Err } from '#x/result/result.ts';
import { hasControlCharacters } from '#x/text/has-control-characters.ts';

import { commandCatalog } from '#contract/command-catalog.ts';
import type { CommandId } from '#contract/command-catalog.ts';
import { menuConditions } from '#contract/menu-conditions.ts';
import { isFontFamilyList } from '#contract/is-font-family-list.ts';
import { normalizePathPrefix } from '#contract/normalize-path-prefix.ts';
import type {
  AppInfo,
  CallHierarchyRequest,
  CallHierarchyView,
  ChatAskedView,
  ChatCancelledView,
  ChatClearedView,
  ChatCommandRequest,
  ChatCompactedView,
  ChatListView,
  ChooseFolderRequest,
  ChooseFolderResponse,
  ClaudeStatusView,
  ClipboardWrittenView,
  CommitInfoView,
  ContextMenuShownView,
  DefinitionRequest,
  DefinitionView,
  DescriptionSheetView,
  ComposeNoteView,
  DiagnosticsRequest,
  DiagnosticsView,
  DiffDisplayView,
  EditorOpenResponse,
  EditorSettingsView,
  AutoeditedNoteView,
  FileAttributesView,
  FilePairView,
  FlowGraphResponse,
  GithubAuthStatusView,
  GithubFailureView,
  GithubReviewPreviewView,
  HoverRequest,
  HoverView,
  PrepareRenameView,
  RenamePreviewView,
  RenameSupportView,
  InvokeChannel,
  InvokeResponse,
  IpcError,
  IpcResult,
  LspRestartedView,
  LspStatusView,
  MainCommandRanView,
  MenuContextRequest,
  MenuStateAppliedView,
  MenuStateRequest,
  ModelRegistryView,
  ModelTestView,
  OpenedConfigView,
  OpenedView,
  SheetNoteSentView,
  OpenPullRequestResponse,
  OpenRemoteBranchResponse,
  OpenSheetRequest,
  PermalinkRequest,
  PermalinkView,
  PostGithubReviewResponse,
  PullRequestSessionView,
  PullRequestTimelineView,
  RemoteBranchSessionView,
  RemoteModelsView,
  RepositoryInspectionView,
  RepositoryTreeView,
  RequestCancelledView,
  ReviewEditsDiscardedView,
  ReviewEditsDiscardView,
  ReviewEditsOpenedView,
  ReviewEditsPlanView,
  ReviewEditsStagedView,
  ReviewEditsView,
  ReviewOrderView,
  ReviewQueueView,
  ReviewView,
  SessionSummary,
  SetFileReviewedResponse,
  SheetFileView,
  SheetHeadView,
  ImageFileView,
  SheetRangeView,
  TerminalAckView,
  TerminalListView,
  TerminalView,
  SetupCommandView,
  SetupStatusView,
  UraExportView,
  UraSavedItemView,
  UraListView,
  ReviewThreadsView,
  UraDeletedView,
  UraItemsEditedView,
  UraOrderView,
  UraRestoredView,
  UraSeverityView,
  UraStagedView,
  UraVerdictStateView,
} from '#contract/ipc-contract.ts';
import { modelRoles } from '#contract/model-roles.ts';
import type { MainServices } from '../main-services.ts';
import type { RequestOptions } from '../request-options.ts';
import { modelEntryInputFrom } from '../models/model-entry-input-from.ts';
import { reviewQueuePrefsSchema } from '../display/review-queue-prefs-schema.ts';
import { modelEntrySchema } from '../models/model-entry-schema.ts';

import { RequestScopes } from './request-scopes.ts';
import type { SupersededKind } from './request-scopes.ts';

/** What the handlers need from Electron itself; tests pass a stub. */
/** The platform hooks, and the scopes superseded loads run in. */
export interface IpcHandlerOptions extends IpcPlatform {
  /** One per app, shared with `request:cancel` and window teardown; a fresh one by default. */
  readonly scopes?: RequestScopes;
}

/** Which window asked, and the kind (and optional id) of the scope its request runs in. */
interface ScopedRequest {
  readonly sender: IpcSender | undefined;
  readonly kind: SupersededKind;
  readonly id?: string | undefined;
}

export interface IpcPlatform {
  /** Absent outside Electron, where `clipboard:write-text` answers `not-wired`. */
  readonly writeClipboard?: (text: string) => Promise<void>;
  /** The system folder picker; absent outside Electron, where `dialog:choose-folder` answers `not-wired`. */
  readonly chooseFolder?: (options: ChooseFolderRequest) => Promise<string | undefined>;
  /**
   * Opens a new sheet window (ADR 0067) for a request main has already checked; absent outside
   * Electron, where `sheet:open` answers `not-wired`.
   */
  readonly openSheet?: (request: OpenSheetRequest) => void;
  /**
   * Opens a sheet of a pull request's description (ADR 0135) once main has read it; absent outside
   * Electron, where `sheet:open-description` answers `not-wired`.
   */
  readonly openDescriptionSheet?: (view: DescriptionSheetView) => void;
  /**
   * The session and commit of the file sheet whose web contents are `webContentsId` (ADR 0067), or
   * `undefined` for any other page; absent outside Electron, where `sheet:add-note` answers
   * `not-wired`.
   */
  readonly sheetOf?: (webContentsId: number) => SheetOrigin | undefined;
  /** Has a main window open its note composer on a sheet's lines (ADR 0162). */
  readonly composeNote?: (view: ComposeNoteView) => void;
  /** Menu state, context menus and main-run commands (ADR 0068); absent outside Electron. */
  readonly menus?: {
    readonly setState: (webContentsId: number, state: MenuStateRequest) => void;
    readonly popup: (webContentsId: number, request: MenuContextRequest) => boolean;
    readonly runMainCommand: (webContentsId: number, id: string) => boolean;
  };
}

/** The session and commit a file sheet shows. */
export interface SheetOrigin {
  readonly sessionId: string;
  readonly sha: string;
}

/** Who called: the web contents of the page, as `registerIpcHandlers` saw it. */
export interface IpcSender {
  readonly webContentsId: number;
}

/** One handler per invoke channel. Each takes the raw, untrusted renderer argument. */
export type IpcHandlers = {
  readonly [C in InvokeChannel]: (
    request: unknown,
    sender?: IpcSender,
  ) => InvokeResponse<C> | Promise<InvokeResponse<C>>;
};

const noRequest = z.undefined();
const httpScheme = /^https?:\/\//u;
const modelId = z.string().min(1).max(80);
const modelIdRequest = z.strictObject({ id: modelId });
const saveModelRequest = z.strictObject({ entry: modelEntrySchema });
const modelRoleRequest = z.strictObject({ role: z.enum(modelRoles), id: modelId });
const modelKeyRequest = z.strictObject({
  id: modelId,
  apiKey: z
    .string()
    .trim()
    .min(1)
    .max(4096)
    .refine((value) => !hasControlCharacters(value) && !value.includes(' ')),
});
const listRemoteModelsRequest = z.strictObject({
  baseUrl: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine((value) => httpScheme.test(value)),
  id: modelId.optional(),
});
const sessionId = z.string().min(1).max(200);
const sessionRequest = z.strictObject({ sessionId });
const reviewRequest = z.strictObject({ sessionId, ignoreWhitespace: z.boolean().optional() });
const revision = z.string().trim().min(1).max(1024);
const localSessionRequest = z.strictObject({
  repoPath: z.string().min(1).max(4096),
  baseRef: revision,
  headRef: revision,
});
const windowsDrivePath = /^[A-Za-z]:[\\/]/u;
const inspectRepositoryRequest = z.strictObject({
  path: z
    .string()
    .min(1)
    .max(4096)
    .refine((value) => {
      return value.startsWith('/') || windowsDrivePath.test(value);
    }, 'expected an absolute path'),
});
const chooseFolderRequest = z.strictObject({
  title: z.string().max(200).optional(),
  defaultPath: z.string().min(1).max(4096).optional(),
});
/** The head the reviewer was shown, which every per-head request carries (ADR 0078). */
const expectedHeadSha = z.string().regex(/^(?:[\da-f]{40}|[\da-f]{64})$/u);
const markReviewedRequest = z.strictObject({ sessionId, expectedHeadSha });
const checkpointId = z.string().min(1).max(200);
const undoMarkReviewedRequest = z.strictObject({ sessionId, checkpointId });
const sinceLastRange = z.strictObject({ kind: z.literal('since-last') });
const wholeRange = z.strictObject({ kind: z.literal('whole') });
const sinceCheckpointRange = z.strictObject({ kind: z.literal('since-checkpoint'), checkpointId });
const reviewRangeRequest = z.strictObject({
  sessionId,
  range: z.discriminatedUnion('kind', [sinceLastRange, wholeRange, sinceCheckpointRange]),
});

const fileReviewedRequest = z.strictObject({
  sessionId,
  path: z.string().min(1).max(4096),
  reviewed: z.boolean(),
  expectedHeadSha,
});

const filePairRequest = z.strictObject({ sessionId, path: z.string().min(1).max(4096) });

const callHierarchyRequest = z.strictObject({
  sessionId,
  expectedHeadSha,
  path: z.string().min(1).max(4096),
  line: z.number().int().min(1).max(10_000_000),
  character: z.number().int().min(0).max(10_000_000).optional(),
  direction: z.enum(['incoming', 'outgoing']),
  nodeId: z.string().min(1).max(200).optional(),
});

const fullSha = z.string().regex(/^(?:[\da-f]{40}|[\da-f]{64})$/u);
/** Repository-relative, `/`-separated, already normal: no `..`, `.` or empty segments, no NUL. */
const sheetPath = z
  .string()
  .min(1)
  .max(4096)
  .refine((value) => {
    return normalizePathPrefix(value) === value;
  }, 'expected a repository-relative path');
const character = z.number().int().min(0).max(10_000_000);

const definitionRequest = z
  .strictObject({
    sessionId,
    sha: fullSha.optional(),
    path: sheetPath,
    line: z.number().int().min(1).max(10_000_000),
    character: character.optional(),
    kind: z.enum(['definition', 'type-definition']).optional(),
    link: z.literal(true).optional(),
  })
  .refine((value) => {
    return value.link === undefined || value.character !== undefined;
  }, 'a link probe needs a character');

const hoverRequest = z.strictObject({
  sessionId,
  sha: fullSha.optional(),
  path: sheetPath,
  line: z.number().int().min(1).max(10_000_000),
  character,
});

const diagnosticsRequest = z.strictObject({
  sessionId,
  sha: fullSha.optional(),
  path: sheetPath,
});

const sheetRange = z
  .strictObject({
    startLine: z.number().int().min(1).max(10_000_000),
    startCharacter: character,
    endLine: z.number().int().min(1).max(10_000_000),
    endCharacter: character,
  })
  .refine((range) => {
    return range.endLine >= range.startLine;
  }, 'endLine comes before startLine');

const openSheetRequest = z.strictObject({
  sessionId,
  sha: fullSha,
  path: sheetPath,
  range: sheetRange.optional(),
});

const sheetFileRequest = z.strictObject({ sessionId, sha: fullSha, path: sheetPath });

const sheetLine = z.number().int().min(1).max(10_000_000);
/** A name the reviewer types for Suggest Rename… (ADR 0163): one line, no control characters. */
const newName = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => {
    return !hasControlCharacters(value) && value.trim() === value;
  }, 'expected a name on one line, without surrounding spaces');
const sheetRename = z.strictObject({ character, newName });
const sheetNoteRequest = z
  .strictObject({
    headSha: fullSha,
    path: sheetPath,
    startLine: sheetLine,
    endLine: sheetLine,
    suggest: z.boolean(),
    rename: sheetRename.optional(),
  })
  .refine((request) => {
    return request.endLine >= request.startLine;
  }, 'endLine comes before startLine')
  .refine((request) => {
    return request.rename === undefined || request.endLine === request.startLine;
  }, 'a rename names one line');
const renameSupportRequest = z.strictObject({
  sessionId,
  sha: fullSha.optional(),
  path: sheetPath,
});
const prepareRenameRequest = z.strictObject({
  sessionId,
  expectedHeadSha,
  path: sheetPath,
  line: sheetLine,
  character,
});
const renameRequest = z.strictObject({
  sessionId,
  expectedHeadSha,
  path: sheetPath,
  line: sheetLine,
  character,
  newName,
});

const permalinkRequest = z
  .strictObject({
    sessionId,
    sha: fullSha,
    path: sheetPath,
    startLine: z.number().int().min(1).max(10_000_000).optional(),
    endLine: z.number().int().min(1).max(10_000_000).optional(),
  })
  .refine((request) => {
    return (
      request.endLine === undefined ||
      (request.startLine !== undefined && request.endLine >= request.startLine)
    );
  }, 'endLine needs a startLine before it');

const commitLinkRequest = z.strictObject({ sessionId, sha: fullSha });

const flowGraphRequest = z.strictObject({
  sessionId,
  path: z.string().min(1).max(4096),
  line: z.number().int().min(1).max(10_000_000),
});

const terminalId = z.string().min(1).max(100);
const terminalCells = z.number().int().min(1).max(1000);
const terminalOpenRequest = z.strictObject({
  sessionId,
  expectedHeadSha,
  cols: terminalCells,
  rows: terminalCells,
});
const terminalWriteRequest = z.strictObject({ terminalId, data: z.string().max(1_048_576) });
const terminalResizeRequest = z.strictObject({
  terminalId,
  cols: terminalCells,
  rows: terminalCells,
});
const terminalCloseRequest = z.strictObject({ terminalId });
const setupStatusRequest = z.strictObject({ sessionId, expectedHeadSha });
const setupSetCommandRequest = z.strictObject({ sessionId, command: z.string().max(10_000) });

const pathPrefix = z
  .string()
  .max(4096)
  .transform((raw, context) => {
    const normalized = normalizePathPrefix(raw);
    if (normalized === undefined) {
      context.addIssue({ code: 'custom', message: 'expected a repository-relative path prefix' });
      return z.NEVER;
    }
    return normalized;
  });

const chatCommand = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('review'),
    pathPrefixes: z.array(pathPrefix).max(64).optional(),
    fresh: z.boolean().optional(),
    effort: z.enum(['low', 'medium', 'high']).optional(),
    verify: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal('summarize') }),
]);

const uuid = z.string().regex(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u);
const commitSha = z.string().regex(/^(?:[\da-f]{40}|[\da-f]{64})$/u);

const repositoryPath = z.string().min(1).max(4096);
const line = z.number().int().min(1).max(10_000_000);
const uraSeverity = z.enum([
  'issue',
  'suggestion',
  'question',
  'nitpick',
  'thought',
  'smell',
  'praise',
  'note',
  'todo',
  'chore',
] satisfies readonly UraSeverityView[]);
const uraVerdict = z.enum(['approve', 'request-changes', 'comment']);
const uraTitle = z.string().max(1000);
const uraBody = z.string().max(100_000);
/** A suggestion's lines may be an insertion (`endLine = startLine - 1`); the domain checks the rest. */
const uraSuggestion = z
  .strictObject({
    id: uuid.exactOptional(),
    path: repositoryPath,
    startLine: line,
    endLine: z.number().int().min(0).max(10_000_000),
    replacement: z.string().max(1_000_000),
  })
  .refine((suggestion) => {
    return suggestion.endLine >= suggestion.startLine - 1;
  }, 'endLine comes before startLine - 1');
const uraSuggestions = z.array(uraSuggestion).max(500);

const uraAnchor = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('lines'),
      path: repositoryPath,
      startLine: line,
      endLine: line,
    })
    .refine((anchor) => {
      return anchor.endLine >= anchor.startLine;
    }, 'endLine comes before startLine'),
  z.strictObject({ kind: z.literal('file'), path: repositoryPath }),
  z.strictObject({ kind: z.literal('change') }),
]);

const uraCreateRequest = z.strictObject({
  sessionId,
  headSha: commitSha.optional(),
  anchor: uraAnchor,
  severity: uraSeverity,
  blocking: z.boolean().optional(),
  title: uraTitle,
  body: uraBody,
  suggestions: uraSuggestions.optional(),
});

const uraUpdateRequest = z.strictObject({
  itemId: uuid,
  severity: uraSeverity.optional(),
  blocking: z.boolean().optional(),
  title: uraTitle.optional(),
  body: uraBody.optional(),
  suggestions: uraSuggestions.optional(),
});

/** At most this many items in one `ura:edit-many` or `ura:delete` (ADR 0144). */
const uraBatchLimit = 1000;

const uraItemIds = z.array(uuid).min(1).max(uraBatchLimit);

const uraStatusActions = [
  z.strictObject({ kind: z.literal('withdraw') }),
  z.strictObject({ kind: z.literal('mark-addressed') }),
  z.strictObject({ kind: z.literal('reopen') }),
] as const;

const uraSeverityChange = z.strictObject({ kind: z.literal('severity'), severity: uraSeverity });

const uraBlockingChange = z.strictObject({ kind: z.literal('blocking'), blocking: z.boolean() });

const uraEditManyRequest = z.strictObject({
  itemIds: uraItemIds,
  change: z.discriminatedUnion('kind', [...uraStatusActions, uraSeverityChange, uraBlockingChange]),
});

const uraDeleteRequest = z.strictObject({ itemIds: uraItemIds });

const uraRestoreRequest = z.strictObject({ deletionId: uuid });

const uraReorderRequest = z.strictObject({
  sessionId,
  itemIds: z.array(uuid).max(10_000),
});

const stageReviewFindingRequest = z.strictObject({
  messageId: uuid,
  finding: z.number().int().min(0).max(1000),
  severity: uraSeverity.optional(),
});

const stageNoteProposalRequest = z.strictObject({
  messageId: uuid,
  proposal: z.number().int().min(0).max(1000),
  severity: uraSeverity.optional(),
});

const uraExportRequest = z.strictObject({
  sessionId,
  target: z.enum(['agent-json', 'agent-xml', 'github']),
  verdict: uraVerdict.optional(),
  summary: z.string().max(65_536).optional(),
});

const verdictChoiceRequest = z.strictObject({
  sessionId,
  verdict: uraVerdict.optional(),
  expectedHeadSha,
});

const maxMentionSpan = 5000;
const chatMention = z
  .strictObject({
    path: pathPrefix,
    side: z.enum(['head', 'base']),
    startLine: line.optional(),
    endLine: line.optional(),
    sha: commitSha,
  })
  .refine((mention) => {
    return (mention.startLine === undefined) === (mention.endLine === undefined);
  }, 'give both lines or neither')
  .refine(
    (mention) => {
      return (
        mention.startLine === undefined ||
        mention.endLine === undefined ||
        (mention.endLine >= mention.startLine &&
          mention.endLine - mention.startLine < maxMentionSpan)
      );
    },
    `expected startLine <= endLine, at most ${String(maxMentionSpan)} lines`,
  );

const chatAskRequest = z.strictObject({
  sessionId,
  question: z.string().trim().min(1).max(8000),
  focus: z.strictObject({ path: repositoryPath, line: line.optional() }).optional(),
  mentions: z.array(chatMention).max(8).optional(),
  command: chatCommand.optional(),
});

const chatClearRequest = z.strictObject({ sessionId, queuedOnly: z.boolean().optional() });

const chatCancelRequest = z.union([
  z.strictObject({ messageId: uuid }),
  z.strictObject({ sessionId }),
]);

const editorOpenRequest = z.strictObject({
  sessionId,
  path: pathPrefix,
  line,
  column: z.number().int().min(1).max(100_000).optional(),
});
/** An editor id (ADR 0141); main checks that it names a configured editor. */
const preferredEditorRequest = z.strictObject({
  editorId: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/u),
});
const reviewEditsPrefixRequest = z.strictObject({ prefix: z.string().min(1).max(100) });
const openReviewEditsRequest = z.strictObject({
  sessionId,
  path: pathPrefix.optional(),
  line: line.optional(),
});
const digestRequest = z.strictObject({ sessionId, digest: z.string().regex(/^[\da-f]{64}$/u) });
const reviewOrderMode = z.enum(['path', 'imports', 'calls', 'size']);
const reviewOrderRequest = z.strictObject({ sessionId, mode: reviewOrderMode.optional() });
/** The preferred code font, a CSS `font-family` list or empty (ADR 0122). */
const fontFamily = z.string().max(400).refine(isFontFamilyList, {
  message: 'expected a font-family list, such as "JetBrains Mono", monospace',
});

const displayRequest = z.strictObject({
  layout: z.enum(['split', 'unified']).optional(),
  ignoreWhitespace: z.boolean().optional(),
  sidebarSide: z.enum(['left', 'right']).optional(),
  showGenerated: z.boolean().optional(),
  showInsights: z.boolean().optional(),
  showDiagnostics: z.boolean().optional(),
  showReviewComments: z.boolean().optional(),
  showClosedNotes: z.boolean().optional(),
  reviewOrder: reviewOrderMode.optional(),
  skipReviewed: z.boolean().optional(),
  reviewQueue: reviewQueuePrefsSchema.optional(),
  reviewQueueBranchPrefixes: z.array(z.string().max(100)).max(8).optional(),
  codeFont: fontFamily.optional(),
  proseFont: fontFamily.optional(),
});

const catalogIds: ReadonlySet<string> = new Set(commandCatalog.map((command) => command.id));
const commandId = z
  .string()
  .max(64)
  .refine((id) => {
    return catalogIds.has(id);
  }, 'expected a catalog command')
  .transform((id) => id as CommandId);
const menuStateRequest = z.strictObject({
  conditions: z.array(z.enum(menuConditions)).max(menuConditions.length),
  checked: z.array(commandId).max(commandCatalog.length),
});
const menuContextRequest = z.strictObject({
  kind: z.enum(['line', 'file', 'tree', 'note', 'reference', 'sheet', 'text']),
  x: z.number().min(0).max(100_000).optional(),
  y: z.number().min(0).max(100_000).optional(),
});
const menuRunMainRequest = z.strictObject({ id: commandId });

const clipboardRequest = z.strictObject({ text: z.string().max(16 * 1024 * 1024) });

const githubAuthRequest = z.strictObject({ host: z.string().min(1).max(253).optional() });
const requestId = z.string().min(1).max(200);
const openPullRequestRequest = z.strictObject({
  ref: z.string().trim().min(1).max(2048),
  repoPath: z.string().trim().min(1).max(4096).optional(),
  requestId: requestId.optional(),
});
const cancelRequestRequest = z.strictObject({ requestId });
const sheetFileReadRequest = z.strictObject({
  sessionId,
  sha: fullSha,
  path: sheetPath,
  requestId: requestId.optional(),
});
const autoeditSuggestion = z
  .strictObject({
    key: z.string().min(1).max(200),
    path: repositoryPath,
    startLine: line,
    endLine: z.number().int().min(0).max(10_000_000),
    replacement: z.string().max(1_000_000),
  })
  .refine((suggestion) => {
    return suggestion.endLine >= suggestion.startLine - 1;
  }, 'endLine comes before startLine - 1');
const autoeditNoteRequest = z.strictObject({
  sessionId,
  headSha: commitSha,
  anchor: uraAnchor,
  severity: uraSeverity,
  blocking: z.boolean().optional(),
  title: uraTitle,
  body: uraBody,
  suggestions: z
    .array(autoeditSuggestion)
    .max(500)
    .refine((suggestions) => {
      return new Set(suggestions.map((suggestion) => suggestion.key)).size === suggestions.length;
    }, 'suggestion keys repeat')
    .optional(),
  requestId: requestId.optional(),
});
const githubReviewRequest = z.strictObject({
  sessionId,
  verdict: uraVerdict.optional(),
  expectedHeadSha,
  summary: z.string().max(65_536).optional(),
});
const githubLinkRequest = z.strictObject({ url: z.string().min(1).max(8192) });
const openUrlRequest = z.strictObject({ url: z.string().min(1).max(8192) });

/**
 * Builds the invoke handlers. The renderer is untrusted, so each handler validates its argument
 * before anything reaches `services`, and answers bad input with an `invalid-request` error.
 * Loads a window only needs the latest of run in a {@link RequestScopes} scope (ADR 0079): a
 * newer one of the same kind from that window, a `request:cancel` naming it, or the window
 * closing aborts it, git included, and it answers `cancelled`.
 */
export function createIpcHandlers(
  services: MainServices,
  appInfo: AppInfo,
  options: IpcHandlerOptions = {},
): IpcHandlers {
  const { scopes = new RequestScopes(), ...platform } = options;
  /** Runs `work` in a scope of `kind` for the sender's window; without a sender, unscoped. */
  const scoped = async <T>(
    { sender, kind, id }: ScopedRequest,
    work: (options: RequestOptions) => Promise<IpcResult<T>>,
  ): Promise<IpcResult<T>> => {
    if (sender === undefined) {
      return work({});
    }
    using scope = scopes.begin(sender.webContentsId, kind, id);
    const result = await work({ signal: scope.signal });
    if (scope.signal.aborted) {
      return err({ code: 'cancelled', message: 'cancelled' });
    }
    return result;
  };

  return {
    'app:get-info': (request): IpcResult<AppInfo> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return ok(appInfo);
      }
      return invalid(parsed.error);
    },
    'session:list': (request): IpcResult<readonly SessionSummary[]> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.list();
      }
      return invalid(parsed.error);
    },
    'session:create-local': async (request): Promise<IpcResult<SessionSummary>> => {
      const parsed = localSessionRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.createLocal(parsed.data);
      }
      return invalid(parsed.error);
    },
    'repository:inspect': async (request): Promise<IpcResult<RepositoryInspectionView>> => {
      const parsed = inspectRepositoryRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.inspectRepository(parsed.data);
      }
      return invalid(parsed.error);
    },
    'dialog:choose-folder': async (request): Promise<IpcResult<ChooseFolderResponse>> => {
      const parsed = chooseFolderRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (platform.chooseFolder === undefined) {
        return err({ code: 'not-wired', message: 'no folder picker outside Electron' });
      }
      const { title, defaultPath } = parsed.data;
      const chosen = await platform.chooseFolder({
        ...(title !== undefined && { title }),
        ...(defaultPath !== undefined && { defaultPath }),
      });
      if (chosen === undefined) {
        return ok({ kind: 'cancelled' });
      }
      return ok({ kind: 'chosen', path: chosen });
    },
    'session:get-review': async (request, sender): Promise<IpcResult<ReviewView>> => {
      const parsed = reviewRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sessionId: id, ignoreWhitespace } = parsed.data;
      return scoped({ sender, kind: 'review' }, async (options) => {
        return services.sessions.getReview(
          { sessionId: id, ...(ignoreWhitespace !== undefined && { ignoreWhitespace }) },
          options,
        );
      });
    },
    'session:mark-reviewed': async (request): Promise<IpcResult<SessionSummary>> => {
      const parsed = markReviewedRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.markReviewed(parsed.data);
      }
      return invalid(parsed.error);
    },
    'session:undo-mark-reviewed': (request): IpcResult<SessionSummary> => {
      const parsed = undoMarkReviewedRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.undoMarkReviewed(parsed.data);
      }
      return invalid(parsed.error);
    },
    'session:set-review-range': (request): IpcResult<SessionSummary> => {
      const parsed = reviewRangeRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.setReviewRange(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review:set-file-reviewed': async (request): Promise<IpcResult<SetFileReviewedResponse>> => {
      const parsed = fileReviewedRequest.safeParse(request);
      if (parsed.success) {
        return services.sessions.setFileReviewed(parsed.data);
      }
      return invalid(parsed.error);
    },
    'session:get-order': async (request, sender): Promise<IpcResult<ReviewOrderView>> => {
      const parsed = reviewOrderRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sessionId: id, mode } = parsed.data;
      return scoped({ sender, kind: 'order' }, async (options) => {
        return services.order.getOrder(
          { sessionId: id, ...(mode !== undefined && { mode }) },
          options,
        );
      });
    },
    'session:get-file-pair': async (request): Promise<IpcResult<FilePairView>> => {
      const parsed = filePairRequest.safeParse(request);
      if (parsed.success) {
        return services.files.getFilePair(parsed.data);
      }
      return invalid(parsed.error);
    },
    'session:get-tree': async (request, sender): Promise<IpcResult<RepositoryTreeView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return scoped({ sender, kind: 'tree' }, async (options) => {
          return services.files.getTree(parsed.data, options);
        });
      }
      return invalid(parsed.error);
    },
    'session:get-file-attributes': async (
      request,
      sender,
    ): Promise<IpcResult<FileAttributesView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return scoped({ sender, kind: 'file-attributes' }, async (options) => {
          return services.files.getFileAttributes(parsed.data, options);
        });
      }
      return invalid(parsed.error);
    },
    'lsp:call-hierarchy': async (request): Promise<IpcResult<CallHierarchyView>> => {
      const parsed = callHierarchyRequest.safeParse(request);
      if (parsed.success) {
        return services.lsp.callHierarchy(withoutUndefined(parsed.data));
      }
      return invalid(parsed.error);
    },
    'lsp:definition': async (request): Promise<IpcResult<DefinitionView>> => {
      const parsed = definitionRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sha, character: column, kind, link, ...required } = parsed.data;
      const definition: DefinitionRequest = {
        ...required,
        ...(sha !== undefined && { sha }),
        ...(column !== undefined && { character: column }),
        ...(kind !== undefined && { kind }),
        ...(link !== undefined && { link }),
      };
      return services.lsp.definition(definition);
    },
    'lsp:hover': async (request): Promise<IpcResult<HoverView>> => {
      const parsed = hoverRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sha, ...required } = parsed.data;
      const hover: HoverRequest = { ...required, ...(sha !== undefined && { sha }) };
      return services.lsp.hover(hover);
    },
    'lsp:diagnostics': async (request): Promise<IpcResult<DiagnosticsView>> => {
      const parsed = diagnosticsRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sha, ...required } = parsed.data;
      const diagnostics: DiagnosticsRequest = { ...required, ...(sha !== undefined && { sha }) };
      return services.lsp.diagnostics(diagnostics);
    },
    'lsp:rename-support': async (request): Promise<IpcResult<RenameSupportView>> => {
      const parsed = renameSupportRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sha, ...required } = parsed.data;
      return services.lsp.renameSupport({ ...required, ...(sha !== undefined && { sha }) });
    },
    'lsp:prepare-rename': async (request, sender): Promise<IpcResult<PrepareRenameView>> => {
      const parsed = prepareRenameRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      return scoped({ sender, kind: 'rename' }, async (options) => {
        return services.lsp.prepareRename(parsed.data, options);
      });
    },
    'lsp:rename': async (request, sender): Promise<IpcResult<RenamePreviewView>> => {
      const parsed = renameRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      return scoped({ sender, kind: 'rename' }, async (options) => {
        return services.lsp.rename(parsed.data, options);
      });
    },
    'sheet:open': async (request): Promise<IpcResult<OpenedView>> => {
      const parsed = openSheetRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (platform.openSheet === undefined) {
        return err({ code: 'not-wired', message: 'no sheet windows outside Electron' });
      }
      const { range, ...required } = parsed.data;
      const sheet: OpenSheetRequest = {
        ...required,
        ...(range !== undefined && { range: range satisfies SheetRangeView }),
      };
      const checked = await services.sheets.checkOpen(sheet);
      if (checked.ok) {
        platform.openSheet(sheet);
      }
      return checked;
    },
    'sheet:get-file': async (request, sender): Promise<IpcResult<SheetFileView>> => {
      const parsed = sheetFileReadRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { requestId: id, ...file } = parsed.data;
      let kind: SupersededKind = 'sheet-file';
      if (id !== undefined) {
        kind = 'named-file';
      }
      return scoped({ sender, kind, id }, async (options) => {
        return services.sheets.getFile(file, options);
      });
    },
    'sheet:add-note': async (request, sender): Promise<IpcResult<SheetNoteSentView>> => {
      const parsed = sheetNoteRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sheetOf, composeNote } = platform;
      if (sheetOf === undefined || composeNote === undefined) {
        return err({ code: 'not-wired', message: 'no main window outside Electron' });
      }
      let sheet: SheetOrigin | undefined;
      if (sender !== undefined) {
        sheet = sheetOf(sender.webContentsId);
      }
      if (sheet === undefined) {
        return err({ code: 'invalid-request', message: 'only a file sheet can ask for a note' });
      }
      const { headSha, path, startLine, endLine, suggest, rename } = parsed.data;
      if (headSha !== sheet.sha) {
        return err({ code: 'invalid-request', message: 'headSha is not the sheet’s commit' });
      }
      const { sessionId } = sheet;
      const checked = await services.sheets.checkLines({
        sessionId,
        sha: headSha,
        path,
        startLine,
        endLine,
      });
      if (!checked.ok) {
        return checked;
      }
      composeNote({
        sessionId,
        headSha,
        path,
        startLine,
        endLine,
        suggest,
        ...(rename !== undefined && { rename }),
      });
      return ok({ sent: true });
    },
    'sheet:open-description': async (request): Promise<IpcResult<OpenedView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (platform.openDescriptionSheet === undefined) {
        return err({ code: 'not-wired', message: 'no sheet windows outside Electron' });
      }
      const description = await readDescription(services, parsed.data.sessionId);
      if (!description.ok) {
        return description;
      }
      platform.openDescriptionSheet(description.value);
      return ok({ opened: true });
    },
    'sheet:get-description': async (request): Promise<IpcResult<DescriptionSheetView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return readDescription(services, parsed.data.sessionId);
      }
      return invalid(parsed.error);
    },
    'media:get-image': async (request): Promise<IpcResult<ImageFileView>> => {
      const parsed = sheetFileRequest.safeParse(request);
      if (parsed.success) {
        return services.sheets.getImage(parsed.data);
      }
      return invalid(parsed.error);
    },
    'sheet:get-head': async (request, sender): Promise<IpcResult<SheetHeadView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return scoped({ sender, kind: 'sheet-head' }, async (options) => {
          return services.sheets.getHead(parsed.data, options);
        });
      }
      return invalid(parsed.error);
    },
    'remote:permalink': async (request): Promise<IpcResult<PermalinkView>> => {
      const parsed = permalinkRequest.safeParse(request);
      if (parsed.success) {
        return services.remote.permalink(permalinkRequestFrom(parsed.data));
      }
      return invalid(parsed.error);
    },
    'remote:open-permalink': async (request): Promise<IpcResult<PermalinkView>> => {
      const parsed = permalinkRequest.safeParse(request);
      if (parsed.success) {
        return services.remote.openPermalink(permalinkRequestFrom(parsed.data));
      }
      return invalid(parsed.error);
    },
    'remote:open-commit': async (request): Promise<IpcResult<PermalinkView>> => {
      const parsed = commitLinkRequest.safeParse(request);
      if (parsed.success) {
        return services.remote.openCommit(parsed.data);
      }
      return invalid(parsed.error);
    },
    'session:get-commit': async (request): Promise<IpcResult<CommitInfoView>> => {
      const parsed = commitLinkRequest.safeParse(request);
      if (parsed.success) {
        return services.commits.getCommit(parsed.data);
      }
      return invalid(parsed.error);
    },
    'flow:get-graph': async (request): Promise<IpcResult<FlowGraphResponse>> => {
      const parsed = flowGraphRequest.safeParse(request);
      if (parsed.success) {
        return services.flow.getGraph(parsed.data);
      }
      return invalid(parsed.error);
    },
    'lsp:restart': async (request): Promise<IpcResult<LspRestartedView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.lsp.restart(parsed.data);
      }
      return invalid(parsed.error);
    },
    'lsp:status': (request): IpcResult<LspStatusView> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.lsp.status();
      }
      return invalid(parsed.error);
    },
    'terminal:open': async (request): Promise<IpcResult<TerminalView>> => {
      const parsed = terminalOpenRequest.safeParse(request);
      if (parsed.success) {
        return services.terminal.open(parsed.data);
      }
      return invalid(parsed.error);
    },
    'terminal:list': (request): IpcResult<TerminalListView> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.terminal.list(parsed.data);
      }
      return invalid(parsed.error);
    },
    'terminal:write': (request): IpcResult<TerminalAckView> => {
      const parsed = terminalWriteRequest.safeParse(request);
      if (parsed.success) {
        return services.terminal.write(parsed.data);
      }
      return invalid(parsed.error);
    },
    'terminal:resize': (request): IpcResult<TerminalAckView> => {
      const parsed = terminalResizeRequest.safeParse(request);
      if (parsed.success) {
        return services.terminal.resize(parsed.data);
      }
      return invalid(parsed.error);
    },
    'terminal:close': (request): IpcResult<TerminalAckView> => {
      const parsed = terminalCloseRequest.safeParse(request);
      if (parsed.success) {
        return services.terminal.close(parsed.data);
      }
      return invalid(parsed.error);
    },
    'setup:status': async (request): Promise<IpcResult<SetupStatusView>> => {
      const parsed = setupStatusRequest.safeParse(request);
      if (parsed.success) {
        return services.setup.status(parsed.data);
      }
      return invalid(parsed.error);
    },
    'setup:set-command': async (request): Promise<IpcResult<SetupCommandView>> => {
      const parsed = setupSetCommandRequest.safeParse(request);
      if (parsed.success) {
        return services.setup.setCommand(parsed.data);
      }
      return invalid(parsed.error);
    },
    'setup:run': async (request): Promise<IpcResult<TerminalView>> => {
      const parsed = terminalOpenRequest.safeParse(request);
      if (parsed.success) {
        return services.setup.run(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:list': async (request): Promise<IpcResult<UraListView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.ura.list(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:create': async (request): Promise<IpcResult<UraSavedItemView>> => {
      const parsed = uraCreateRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { headSha, blocking, suggestions, ...required } = parsed.data;
      return services.ura.create({
        ...required,
        ...(headSha !== undefined && { headSha }),
        ...(blocking !== undefined && { blocking }),
        ...(suggestions !== undefined && { suggestions }),
      });
    },
    'ura:update': async (request): Promise<IpcResult<UraSavedItemView>> => {
      const parsed = uraUpdateRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { itemId, severity, blocking, title, body, suggestions } = parsed.data;
      return services.ura.update({
        itemId,
        ...(severity !== undefined && { severity }),
        ...(blocking !== undefined && { blocking }),
        ...(title !== undefined && { title }),
        ...(body !== undefined && { body }),
        ...(suggestions !== undefined && { suggestions }),
      });
    },
    'ura:edit-many': async (request): Promise<IpcResult<UraItemsEditedView>> => {
      const parsed = uraEditManyRequest.safeParse(request);
      if (parsed.success) {
        return services.ura.editMany(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:delete': (request): IpcResult<UraDeletedView> => {
      const parsed = uraDeleteRequest.safeParse(request);
      if (parsed.success) {
        return services.ura.delete(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:restore': (request): IpcResult<UraRestoredView> => {
      const parsed = uraRestoreRequest.safeParse(request);
      if (parsed.success) {
        return services.ura.restore(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:reorder': (request): IpcResult<UraOrderView> => {
      const parsed = uraReorderRequest.safeParse(request);
      if (parsed.success) {
        return services.ura.reorder(parsed.data);
      }
      return invalid(parsed.error);
    },
    'ura:stage-review-finding': async (request): Promise<IpcResult<UraStagedView>> => {
      const parsed = stageReviewFindingRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { severity, ...required } = parsed.data;
      return services.ura.stageReviewFinding({
        ...required,
        ...(severity !== undefined && { severity }),
      });
    },
    'ura:stage-note-proposal': async (request): Promise<IpcResult<UraStagedView>> => {
      const parsed = stageNoteProposalRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { severity, ...required } = parsed.data;
      return services.ura.stageNoteProposal({
        ...required,
        ...(severity !== undefined && { severity }),
      });
    },
    'ura:set-verdict': (request): IpcResult<UraVerdictStateView> => {
      const parsed = verdictChoiceRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sessionId: id, verdict, expectedHeadSha: head } = parsed.data;
      return services.ura.setVerdict({
        sessionId: id,
        expectedHeadSha: head,
        ...(verdict !== undefined && { verdict }),
      });
    },
    'ura:export': async (request): Promise<IpcResult<UraExportView>> => {
      const parsed = uraExportRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { verdict, summary, ...required } = parsed.data;
      return services.ura.export({
        ...required,
        ...(verdict !== undefined && { verdict }),
        ...(summary !== undefined && { summary }),
      });
    },
    'ura:autoedit-note': async (request, sender): Promise<IpcResult<AutoeditedNoteView>> => {
      const parsed = autoeditNoteRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { requestId: id, blocking, suggestions, ...draft } = parsed.data;
      return scoped({ sender, kind: 'note-draft', id }, async (options) => {
        return services.drafting.autoeditNote(
          {
            ...draft,
            ...(blocking !== undefined && { blocking }),
            ...(suggestions !== undefined && { suggestions }),
          },
          options,
        );
      });
    },
    'chat:ask': async (request): Promise<IpcResult<ChatAskedView>> => {
      const parsed = chatAskRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { focus, mentions, command, ...required } = parsed.data;
      return services.chat.ask({
        ...required,
        ...(command !== undefined && { command: chatCommandFrom(command) }),
        ...(focus !== undefined && {
          focus: { path: focus.path, ...(focus.line !== undefined && { line: focus.line }) },
        }),
        ...(mentions !== undefined &&
          mentions.length > 0 && {
            mentions: mentions.map(({ path, side, startLine, endLine, sha }) => {
              return {
                path,
                side,
                ...(startLine !== undefined && endLine !== undefined && { startLine, endLine }),
                sha,
              };
            }),
          }),
      });
    },
    'chat:list': (request): IpcResult<ChatListView> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.chat.list(parsed.data);
      }
      return invalid(parsed.error);
    },
    'chat:cancel': (request): IpcResult<ChatCancelledView> => {
      const parsed = chatCancelRequest.safeParse(request);
      if (parsed.success) {
        return services.chat.cancel(parsed.data);
      }
      return invalid(parsed.error);
    },
    'request:cancel': (request, sender): IpcResult<RequestCancelledView> => {
      const parsed = cancelRequestRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      return ok({
        cancelled:
          sender !== undefined && scopes.cancel(sender.webContentsId, parsed.data.requestId),
      });
    },
    'chat:compact': async (request): Promise<IpcResult<ChatCompactedView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.chat.compact(parsed.data);
      }
      return invalid(parsed.error);
    },
    'chat:clear': (request): IpcResult<ChatClearedView> => {
      const parsed = chatClearRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { queuedOnly, ...required } = parsed.data;
      return services.chat.clear({ ...required, ...(queuedOnly === true && { queuedOnly }) });
    },
    'editor:open': async (request): Promise<IpcResult<EditorOpenResponse>> => {
      const parsed = editorOpenRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { column, ...required } = parsed.data;
      return services.editor.open({ ...required, ...(column !== undefined && { column }) });
    },
    'editor:get-settings': async (request): Promise<IpcResult<EditorSettingsView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.editor.getSettings();
      }
      return invalid(parsed.error);
    },
    'editor:set-preferred': async (request): Promise<IpcResult<EditorSettingsView>> => {
      const parsed = preferredEditorRequest.safeParse(request);
      if (parsed.success) {
        return services.editor.setPreferred(parsed.data);
      }
      return invalid(parsed.error);
    },
    'editor:set-review-edits-prefix': async (request): Promise<IpcResult<EditorSettingsView>> => {
      const parsed = reviewEditsPrefixRequest.safeParse(request);
      if (parsed.success) {
        return services.editor.setReviewEditsPrefix(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review-edits:get': async (request): Promise<IpcResult<ReviewEditsView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.reviewEdits.get(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review-edits:open': async (request): Promise<IpcResult<ReviewEditsOpenedView>> => {
      const parsed = openReviewEditsRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { path, line: at, ...required } = parsed.data;
      return services.reviewEdits.open({
        ...required,
        ...(path !== undefined && { path }),
        ...(at !== undefined && { line: at }),
      });
    },
    'review-edits:preview-suggestions': async (
      request,
    ): Promise<IpcResult<ReviewEditsPlanView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.reviewEdits.previewSuggestions(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review-edits:stage-suggestions': async (
      request,
    ): Promise<IpcResult<ReviewEditsStagedView>> => {
      const parsed = digestRequest.safeParse(request);
      if (parsed.success) {
        return services.reviewEdits.stageSuggestions(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review-edits:preview-discard': async (request): Promise<IpcResult<ReviewEditsDiscardView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.reviewEdits.previewDiscard(parsed.data);
      }
      return invalid(parsed.error);
    },
    'review-edits:discard': async (request): Promise<IpcResult<ReviewEditsDiscardedView>> => {
      const parsed = digestRequest.safeParse(request);
      if (parsed.success) {
        return services.reviewEdits.discard(parsed.data);
      }
      return invalid(parsed.error);
    },
    'github:auth-status': async (request): Promise<IpcResult<GithubAuthStatusView>> => {
      const parsed = githubAuthRequest.safeParse(request ?? {});
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { host } = parsed.data;
      return services.github.authStatus({ ...(host !== undefined && { host }) });
    },
    'github:open-pr': async (request, sender): Promise<IpcResult<OpenPullRequestResponse>> => {
      const parsed = openPullRequestRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { ref, repoPath, requestId: id } = parsed.data;
      return scoped({ sender, kind: 'open-pull-request', id }, async (options) => {
        return services.github.openPullRequest(
          { ref, ...(repoPath !== undefined && { repoPath }) },
          options,
        );
      });
    },
    'display:get': async (request): Promise<IpcResult<DiffDisplayView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.display.get();
      }
      return invalid(parsed.error);
    },
    'display:set': async (request): Promise<IpcResult<DiffDisplayView>> => {
      const parsed = displayRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const {
        layout,
        ignoreWhitespace,
        sidebarSide,
        showGenerated,
        showInsights,
        showDiagnostics,
        showReviewComments,
        showClosedNotes,
        reviewOrder,
        skipReviewed,
        reviewQueue,
        reviewQueueBranchPrefixes,
        codeFont,
        proseFont,
      } = parsed.data;
      return services.display.set({
        ...(layout !== undefined && { layout }),
        ...(ignoreWhitespace !== undefined && { ignoreWhitespace }),
        ...(sidebarSide !== undefined && { sidebarSide }),
        ...(showGenerated !== undefined && { showGenerated }),
        ...(showInsights !== undefined && { showInsights }),
        ...(showDiagnostics !== undefined && { showDiagnostics }),
        ...(showReviewComments !== undefined && { showReviewComments }),
        ...(showClosedNotes !== undefined && { showClosedNotes }),
        ...(reviewOrder !== undefined && { reviewOrder }),
        ...(skipReviewed !== undefined && { skipReviewed }),
        ...(reviewQueue !== undefined && { reviewQueue }),
        ...(reviewQueueBranchPrefixes !== undefined && { reviewQueueBranchPrefixes }),
        ...(codeFont !== undefined && { codeFont }),
        ...(proseFont !== undefined && { proseFont }),
      });
    },
    'queue:get': async (request): Promise<IpcResult<ReviewQueueView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.queue.get();
      }
      return invalid(parsed.error);
    },
    'queue:refresh': async (request): Promise<IpcResult<ReviewQueueView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.queue.refresh();
      }
      return invalid(parsed.error);
    },
    'github:get-pr': async (request): Promise<IpcResult<PullRequestSessionView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.github.getPullRequest(parsed.data.sessionId);
      }
      return invalid(parsed.error);
    },
    'github:open-branch': async (request, sender): Promise<IpcResult<OpenRemoteBranchResponse>> => {
      const parsed = openPullRequestRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { ref, repoPath, requestId: id } = parsed.data;
      // One open at a time per window, pull request or branch (ADR 0112).
      return scoped({ sender, kind: 'open-pull-request', id }, async (options) => {
        return services.github.openBranch(
          { ref, ...(repoPath !== undefined && { repoPath }) },
          options,
        );
      });
    },
    'github:get-branch': async (request): Promise<IpcResult<RemoteBranchSessionView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.github.getBranch(parsed.data.sessionId);
      }
      return invalid(parsed.error);
    },
    'github:get-timeline': async (
      request,
    ): Promise<IpcResult<PullRequestTimelineView | GithubFailureView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.github.getTimeline(parsed.data.sessionId);
      }
      return invalid(parsed.error);
    },
    'review:get-threads': async (
      request,
    ): Promise<IpcResult<ReviewThreadsView | GithubFailureView>> => {
      const parsed = sessionRequest.safeParse(request);
      if (parsed.success) {
        return services.threads.getThreads(parsed.data.sessionId);
      }
      return invalid(parsed.error);
    },
    'github:preview-review': async (
      request,
    ): Promise<IpcResult<GithubReviewPreviewView | GithubFailureView>> => {
      const parsed = githubReviewRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sessionId: id, verdict, expectedHeadSha: head } = parsed.data;
      return services.github.previewReview({
        sessionId: id,
        expectedHeadSha: head,
        ...(verdict !== undefined && { verdict }),
      });
    },
    'github:post-review': async (request): Promise<IpcResult<PostGithubReviewResponse>> => {
      const parsed = githubReviewRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { sessionId: id, verdict, expectedHeadSha: head, summary } = parsed.data;
      return services.github.postReview({
        sessionId: id,
        expectedHeadSha: head,
        ...(verdict !== undefined && { verdict }),
        ...(summary !== undefined && { summary }),
      });
    },
    'github:open-link': async (request): Promise<IpcResult<OpenedView>> => {
      const parsed = githubLinkRequest.safeParse(request);
      if (parsed.success) {
        return services.github.openLink(parsed.data);
      }
      return invalid(parsed.error);
    },
    'shell:open-url': async (request): Promise<IpcResult<OpenedView>> => {
      const parsed = openUrlRequest.safeParse(request);
      if (parsed.success) {
        return services.shell.openUrl(parsed.data);
      }
      return invalid(parsed.error);
    },
    'menu:set-state': (request, sender): IpcResult<MenuStateAppliedView> => {
      const parsed = menuStateRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (sender === undefined || platform.menus === undefined) {
        return err({ code: 'not-wired', message: 'no menus outside Electron' });
      }
      platform.menus.setState(sender.webContentsId, parsed.data);
      return ok({ applied: true });
    },
    'menu:context': (request, sender): IpcResult<ContextMenuShownView> => {
      const parsed = menuContextRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (sender === undefined || platform.menus === undefined) {
        return err({ code: 'not-wired', message: 'no menus outside Electron' });
      }
      const { kind, x, y } = parsed.data;
      return ok({
        shown: platform.menus.popup(sender.webContentsId, {
          kind,
          ...(x !== undefined && { x }),
          ...(y !== undefined && { y }),
        }),
      });
    },
    'menu:run-main': (request, sender): IpcResult<MainCommandRanView> => {
      const parsed = menuRunMainRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (sender === undefined || platform.menus === undefined) {
        return err({ code: 'not-wired', message: 'no menus outside Electron' });
      }
      if (platform.menus.runMainCommand(sender.webContentsId, parsed.data.id)) {
        return ok({ ran: true });
      }
      return err({ code: 'refused', message: `${parsed.data.id} is not a main-process command` });
    },
    'claude:status': async (request): Promise<IpcResult<ClaudeStatusView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.claude.status();
      }
      return invalid(parsed.error);
    },
    'models:list': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.models.list();
      }
      return invalid(parsed.error);
    },
    'models:save': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = saveModelRequest.safeParse(request);
      if (parsed.success) {
        return services.models.save(modelEntryInputFrom(parsed.data.entry));
      }
      return invalid(parsed.error);
    },
    'models:remove': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = modelIdRequest.safeParse(request);
      if (parsed.success) {
        return services.models.remove(parsed.data.id);
      }
      return invalid(parsed.error);
    },
    'models:set-role': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = modelRoleRequest.safeParse(request);
      if (parsed.success) {
        return services.models.setRole(parsed.data.role, parsed.data.id);
      }
      return invalid(parsed.error);
    },
    'models:set-key': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = modelKeyRequest.safeParse(request);
      // Never echo the request: a validation message could quote the key.
      if (parsed.success) {
        return services.models.setKey({ id: parsed.data.id, apiKey: parsed.data.apiKey });
      }
      return err({
        code: 'invalid-request',
        message: 'expected { id, apiKey } with a key of 1 to 4096 printable characters',
      });
    },
    'models:remove-key': async (request): Promise<IpcResult<ModelRegistryView>> => {
      const parsed = modelIdRequest.safeParse(request);
      if (parsed.success) {
        return services.models.removeKey(parsed.data.id);
      }
      return invalid(parsed.error);
    },
    'models:list-remote': async (request): Promise<IpcResult<RemoteModelsView>> => {
      const parsed = listRemoteModelsRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      const { baseUrl, id } = parsed.data;
      return services.models.listRemote({ baseUrl, ...(id !== undefined && { id }) });
    },
    'models:test': async (request): Promise<IpcResult<ModelTestView>> => {
      const parsed = modelIdRequest.safeParse(request);
      if (parsed.success) {
        return services.models.test(parsed.data.id);
      }
      return invalid(parsed.error);
    },
    'language-servers:open-config': async (): Promise<IpcResult<OpenedConfigView>> => {
      return services.languageServerConfig.open();
    },
    'editor:open-settings-file': async (request): Promise<IpcResult<OpenedConfigView>> => {
      const parsed = noRequest.safeParse(request);
      if (parsed.success) {
        return services.editor.openSettingsFile();
      }
      return invalid(parsed.error);
    },
    'clipboard:write-text': async (request): Promise<IpcResult<ClipboardWrittenView>> => {
      const parsed = clipboardRequest.safeParse(request);
      if (!parsed.success) {
        return invalid(parsed.error);
      }
      if (platform.writeClipboard === undefined) {
        return err({ code: 'not-wired', message: 'no clipboard outside Electron' });
      }
      await platform.writeClipboard(parsed.data.text);
      return ok({ length: parsed.data.text.length });
    },
  };
}

/** The description a sheet prints (ADR 0135): what main last read of the session's pull request. */
async function readDescription(
  services: MainServices,
  sessionId: string,
): Promise<IpcResult<DescriptionSheetView>> {
  const session = await services.github.getPullRequest(sessionId);
  if (!session.ok) {
    return session;
  }
  return ok({ sessionId: session.value.sessionId, pullRequest: session.value.pullRequest });
}

function permalinkRequestFrom(request: z.infer<typeof permalinkRequest>): PermalinkRequest {
  const { startLine, endLine, ...required } = request;
  return {
    ...required,
    ...(startLine !== undefined && { startLine }),
    ...(endLine !== undefined && { endLine }),
  };
}

function withoutUndefined(request: z.infer<typeof callHierarchyRequest>): CallHierarchyRequest {
  const { character, nodeId, ...required } = request;
  return {
    ...required,
    ...(character !== undefined && { character }),
    ...(nodeId !== undefined && { nodeId }),
  };
}

function chatCommandFrom(command: z.infer<typeof chatCommand>): ChatCommandRequest {
  if (command.kind === 'summarize') {
    return command;
  }
  const { pathPrefixes, fresh, effort, verify } = command;
  const prefixes = [...new Set(pathPrefixes)];
  return {
    kind: 'review',
    ...(prefixes.length > 0 && { pathPrefixes: prefixes }),
    ...(fresh === true && { fresh }),
    ...(effort !== undefined && { effort }),
    ...(verify !== undefined && { verify }),
  };
}

function invalid(error: z.ZodError): Err<IpcError> {
  return err({ code: 'invalid-request', message: z.prettifyError(error) });
}
