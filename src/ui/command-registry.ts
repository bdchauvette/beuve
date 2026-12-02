import { commandCatalog } from '#contract/command-catalog.ts';
import type { CatalogCommand, CommandId } from '#contract/command-catalog.ts';

import type { ZoneId } from './zones.ts';

/** What running a command does in the main window. */
export type CommandRun =
  /** `beuve-app` runs it itself. */
  | { readonly kind: 'app' }
  /** Focuses the zone and hands it the command id, so the zone's own method runs it. */
  | { readonly kind: 'zone'; readonly zone: ZoneId }
  /**
   * A chat command: runs `text` at once, or, when it takes an argument, opens the chat with
   * `text` typed for the reviewer to finish.
   */
  | { readonly kind: 'slash'; readonly text: string; readonly isPrefill: boolean }
  /** Main runs it (Settings, About, …): the palette asks with `menu:run-main`. */
  | { readonly kind: 'main' }
  /**
   * Nothing runs in the main window: a key that only means something in place (typing in the
   * chat, a portal), or a command only a sheet window has (Back, Forward).
   */
  | { readonly kind: 'none' };

/** What the main window adds to a catalog command. */
interface CommandBehavior {
  readonly run: CommandRun;
  /** The chat command and its usage, e.g. `/review --effort=low|medium|high`. */
  readonly slash?: string;
  /** The `/help` line after the usage; defaults to the title. */
  readonly help?: string;
  /** Left out of the palette, where other commands already do the same (ADR 0150). */
  readonly inPalette?: false;
}

/** A catalog command (ADR 0068) with what running it does in the main window. */
export type CommandDefinition = CatalogCommand & CommandBehavior & { readonly id: CommandId };

/**
 * Every catalog command with its behavior in the main window, in catalog order. The palette, the
 * Keyboard Shortcuts window and `/help` read this list, and `menu:run` dispatches through it, so
 * no command can be in one and not the others. Titles and keys live in the catalog only.
 */
export const commandRegistry: readonly CommandDefinition[] = Object.freeze(registered());

function registered(): CommandDefinition[] {
  const table = behaviors();
  return commandCatalog.map((command): CommandDefinition => {
    return { ...command, ...table[command.id] };
  });
}

function behaviors(): Readonly<Record<CommandId, CommandBehavior>> {
  const app: CommandBehavior = { run: { kind: 'app' } };
  const main: CommandBehavior = { run: { kind: 'main' } };
  const none: CommandBehavior = { run: { kind: 'none' } };
  const diff: CommandBehavior = { run: { kind: 'zone', zone: 'diff' } };
  const noteList: CommandBehavior = { run: { kind: 'zone', zone: 'ura' } };
  const noteListMenuOnly: CommandBehavior = { ...noteList, inPalette: false };
  const chatZone: CommandBehavior = { run: { kind: 'zone', zone: 'chat' } };
  return {
    about: main,
    settings: main,
    open: app,
    'review-queue': app,
    'export-agent-xml': app,
    'export-agent-json': app,
    'export-github': app,
    'post-review': app,
    'close-all-sheets': main,
    'copy-permalink': app,
    'copy-path': app,
    'copy-relative-line': app,
    find: app,
    'find-next': app,
    'find-previous': app,
    'find-selection': app,
    'find-match-case': app,
    palette: app,
    'toggle-sidebar': app,
    'toggle-terminal': app,
    'sidebar-overview': app,
    'sidebar-files': app,
    'sidebar-review': app,
    'sidebar-chat': app,
    'sidebar-left': app,
    'sidebar-right': app,
    'flip-sidebar': app,
    'diff-split': app,
    'diff-inline': app,
    whitespace: app,
    'toggle-generated': app,
    'toggle-insights': app,
    'toggle-review-comments': app,
    'toggle-closed-notes': app,
    'toggle-diagnostics': {
      ...app,
      help: "show or hide the language servers' underlines and counts on the diff; the servers keep running and the configuration is untouched; remembered in settings.json",
    },
    'tree-mode': app,
    'order-path': app,
    'order-imports': app,
    'order-calls': app,
    'order-size': app,
    expand: diff,
    collapse: diff,
    back: none,
    forward: none,
    'toggle-rendered': diff,
    'next-hunk': diff,
    'previous-hunk': diff,
    'next-file': diff,
    'previous-file': diff,
    'toggle-skip-reviewed': app,
    'go-to-file': app,
    'open-definition': app,
    'open-type-definition': app,
    'cycle-zone': app,
    'cycle-zone-back': app,
    'toggle-reviewed': app,
    'save-progress': app,
    'undo-save-progress': app,
    'range-since-saved': app,
    'range-whole': app,
    stage: diff,
    'add-suggestion': diff,
    peek: diff,
    'suggest-rename': app,
    flow: diff,
    stop: app,
    'open-in-editor': app,
    'open-in-sheet': app,
    'open-description-in-sheet': app,
    'editor-settings': main,
    'open-review-edits': app,
    'harvest-review-edits': app,
    'discard-review-edits': app,
    'open-permalink': app,
    'commit-pairs': app,
    'reload-review': app,
    'note-show': noteList,
    'note-edit': noteList,
    'note-withdraw': noteList,
    'note-delete': noteList,
    'undo-delete-note': app,
    'note-blocking': noteList,
    'note-change-label': noteList,
    'note-addressed': noteList,
    'note-status-open': noteListMenuOnly,
    'note-status-addressed': noteListMenuOnly,
    'note-status-withdrawn': noteListMenuOnly,
    'note-label-issue': noteList,
    'note-label-suggestion': noteList,
    'note-label-question': noteList,
    'note-label-nitpick': noteList,
    'note-label-thought': noteList,
    'note-label-smell': noteList,
    'note-label-praise': noteList,
    'note-label-note': noteList,
    'note-label-todo': noteList,
    'note-label-chore': noteList,
    'note-move-up': noteList,
    'note-move-down': noteList,
    'autoedit-note': app,
    'note-select-all': noteList,
    'note-move': none,
    'note-extend-selection': none,
    'note-clear-selection': none,
    'suggestion-move': none,
    'run-setup': app,
    'edit-setup-command': app,
    'restart-language-servers': app,
    chat: app,
    'add-to-chat': app,
    'previous-message': chatZone,
    'next-message': chatZone,
    summarize: {
      run: { kind: 'slash', text: '/summarize', isPrefill: false },
      slash: '/summarize',
      help: 'beuve’s own summary of the change, written from the diff and the code, never the pull request description: what changed, why (inferred), risky areas and files by purpose, with links',
    },
    abstract: {
      run: { kind: 'slash', text: '/abstract', isPrefill: false },
      slash: '/abstract',
      help: 'the same as /summarize',
    },
    review: {
      run: { kind: 'slash', text: '/review', isPrefill: false },
      slash: '/review',
      help: 'a preliminary review as a chat answer: findings with severity and confidence, each checked against the code by a second, cheaper pass (unconfirmed ones are dropped) and stageable one by one. Uses your Claude Code login; the diff and any worktree files Claude reads are sent to Anthropic under your account’s terms.',
    },
    'review-paths': {
      run: { kind: 'slash', text: '/review ', isPrefill: true },
      slash: '/review <path-prefix>…',
      help: 'only files at or under these paths, e.g. /review src/ui docs/adr',
    },
    'review-fresh': {
      run: { kind: 'slash', text: '/review --fresh', isPrefill: false },
      slash: '/review --fresh',
      help: 'rerun even if the chat already reviewed this head and scope (otherwise that answer is repeated)',
    },
    'review-no-verify': {
      run: { kind: 'slash', text: '/review --no-verify', isPrefill: false },
      slash: '/review --no-verify',
      help: 'skip the second pass: faster and cheaper, but findings stay unchecked',
    },
    'review-effort-low': {
      run: { kind: 'slash', text: '/review --effort=low', isPrefill: false },
      slash: '/review --effort=low|medium|high',
      help: 'how hard Claude Code thinks',
    },
    'review-effort-medium': {
      run: { kind: 'slash', text: '/review --effort=medium', isPrefill: false },
    },
    'review-effort-high': {
      run: { kind: 'slash', text: '/review --effort=high', isPrefill: false },
    },
    'compact-chat': {
      run: { kind: 'slash', text: '/compact', isPrefill: false },
      slash: '/compact',
      help: 'condense the conversation so far into a short note with its citations; later questions send the note instead of the older turns, which stay readable above it',
    },
    'clear-queue': {
      run: { kind: 'slash', text: '/clear queue', isPrefill: false },
      slash: '/clear queue',
      help: 'drop only the questions and commands still waiting; the running answer goes on',
    },
    'clear-chat': {
      run: { kind: 'slash', text: '/clear', isPrefill: false },
      slash: '/clear',
      help: 'delete this session’s chat (stops the answer in progress and empties the queue)',
    },
    help: {
      run: { kind: 'slash', text: '/help', isPrefill: false },
      slash: '/help',
      help: 'this list.',
    },
    'chat-ask': none,
    'chat-back': none,
    'chat-pills': none,
    'chat-chips': none,
    'chat-complete': none,
    'emoji-complete': none,
    'close-portal': none,
    'portal-walk': none,
    'sheet-cursor': none,
    'list-move': none,
    shortcuts: app,
    'github-home': main,
    'show-log': main,
    'reset-database': main,
  };
}
