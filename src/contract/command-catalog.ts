/** The menu bar's top-level menus (ADR 0068). `app` exists on macOS only. */
export type TopMenu =
  | 'app'
  | 'file'
  | 'edit'
  | 'view'
  | 'navigate'
  | 'analyze'
  | 'review'
  | 'note'
  | 'chat'
  | 'window'
  | 'help';

/**
 * What a right-click lands on: a diff line or selection, a file header, a tree row, a file a chat
 * answer names (`reference`, ADR 0128), …
 */
export type ContextKind = 'line' | 'file' | 'tree' | 'note' | 'reference' | 'sheet';

/** The windows beuve opens; a command runs only in the kinds it lists. */
export type WindowKind = 'main' | 'sheet' | 'settings';

/** The two keyboard layouts: macOS, and Linux (also used for any other platform). */
export type KeyPlatform = 'mac' | 'linux';

/**
 * What a window reports about itself (`menu:set-state`) so main can enable menu items. A command
 * is enabled when every condition in its `when` holds; `text-focus` suspends `textConflict` ones.
 */
export type MenuCondition =
  | 'session'
  | 'file'
  | 'diff-target'
  | 'suggestion-target'
  | 'rename-target'
  | 'note-item'
  | 'busy'
  | 'pull-request'
  | 'staged'
  | 'back'
  | 'forward'
  | 'text-focus'
  | 'terminal-focus';

/** Where a command sits in the menu bar; items sort by `group`, then catalog order. */
export interface MenuPlace {
  readonly menu: TopMenu;
  readonly group: number;
  /** A submenu of `menu`, created at the place of its first item. */
  readonly submenu?: string;
  /** Separators inside the submenu. */
  readonly subgroup?: number;
}

/** Electron accelerator strings per platform; `…Alt` ones become hidden menu items. */
export interface CommandKeys {
  readonly mac?: string;
  readonly linux?: string;
  readonly macAlt?: readonly string[];
  readonly linuxAlt?: readonly string[];
}

/** Keys that work only where the focus is (a list, an input); never menu accelerators. */
export interface InPlaceKeys {
  readonly area: 'Review notes' | 'Chat' | 'Portals' | 'Sheets' | 'Files and lists';
  readonly keys: readonly string[];
  /** The keys on Linux when they differ (Ctrl where macOS has ⌘). */
  readonly linuxKeys?: readonly string[];
}

/** What the palette and a menu call a command in one state (ADR 0144). */
export interface CommandNames {
  readonly title: string;
  /** The menu label when it differs from `title`. */
  readonly label?: string;
}

/**
 * A symbol beside a menu item (ADR 0144), drawn by main: an SF Symbol on macOS, a bitmap of its
 * own on Linux.
 */
export type MenuIcon = 'arrow-up' | 'arrow-down';

export interface CatalogCommand {
  readonly id: string;
  /** What the palette and the shortcuts window call it. */
  readonly title: string;
  /** The menu label when it differs from `title` (inside a submenu that already names the topic). */
  readonly label?: string;
  readonly menu?: MenuPlace;
  /** The place on Linux when it differs (Linux has no app menu). */
  readonly linuxMenu?: MenuPlace;
  /** The label on Linux when it differs (Preferences instead of Settings). */
  readonly linuxLabel?: string;
  readonly keys?: CommandKeys;
  readonly inPlace?: InPlaceKeys;
  /** The chord means something in a text field, so it is suspended while one has focus. */
  readonly textConflict?: true;
  /**
   * The chord still works while a terminal has the keyboard (ADR 0095). Every other keyed command
   * is disabled then on Linux, where its Ctrl chord is a shell's (Ctrl-D, Ctrl-R, Ctrl-K).
   */
  readonly keepsInTerminal?: true;
  /**
   * With no main window open (macOS keeps the app running after the last one closes), choosing it
   * opens a main window and runs the command there, whatever window has focus.
   */
  readonly opensMainWindow?: true;
  readonly when?: readonly MenuCondition[];
  readonly toggle?: 'checkbox' | 'radio';
  /**
   * The names the command takes while the window lists it in `checked` (ADR 0144), for a command
   * whose action flips with the state of what it acts on: Withdraw Note becomes Restore Note. The
   * menus and the palette show them instead of `title` and `label`, with no check mark; the
   * shortcuts window shows both. Such a command has no `toggle`.
   */
  readonly checkedNames?: CommandNames;
  /** A symbol the menus show beside the command (ADR 0144). */
  readonly icon?: MenuIcon;
  readonly context?: readonly ContextKind[];
  readonly windows: readonly WindowKind[];
  /** `main` runs it in the main process; `window` sends `menu:run` to the focused window. */
  readonly handler: 'main' | 'window';
}

const entries = Object.freeze([
  // beuve (macOS app menu); Linux puts these in Help and Edit.
  {
    id: 'about',
    title: 'About beuve',
    menu: { menu: 'app', group: 0 },
    linuxMenu: { menu: 'help', group: 9 },
    windows: everywhere(),
    handler: 'main',
  },
  {
    id: 'settings',
    title: 'Settings…',
    linuxLabel: 'Preferences…',
    menu: { menu: 'app', group: 1 },
    linuxMenu: { menu: 'edit', group: 9 },
    keys: { mac: 'Cmd+,', linux: 'Ctrl+,' },
    windows: everywhere(),
    handler: 'main',
  },
  // File
  {
    id: 'open',
    title: 'Open Pull Request or Branch…',
    menu: { menu: 'file', group: 0 },
    keys: { mac: 'Cmd+O', linux: 'Ctrl+O' },
    opensMainWindow: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-queue',
    title: 'Review Queue',
    menu: { menu: 'file', group: 0 },
    keys: { mac: 'Shift+Cmd+R', linux: 'Ctrl+Shift+R' },
    opensMainWindow: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'export-agent-xml',
    title: 'Copy Review as XML',
    label: 'Copy as XML',
    menu: { menu: 'file', group: 3, submenu: 'Export Review' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'export-agent-json',
    title: 'Copy Review as JSON',
    label: 'Copy as JSON',
    menu: { menu: 'file', group: 3, submenu: 'Export Review' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'export-github',
    title: 'Copy GitHub Review (JSON)',
    label: 'Copy GitHub Review (JSON)',
    menu: { menu: 'file', group: 3, submenu: 'Export Review' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'post-review',
    title: 'Post Review to GitHub…',
    menu: { menu: 'file', group: 3 },
    when: ['pull-request', 'staged'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'close-all-sheets',
    title: 'Close All Sheets',
    menu: { menu: 'file', group: 4 },
    keys: { mac: 'Alt+Cmd+W' },
    windows: everywhere(),
    handler: 'main',
  },
  // Edit
  {
    id: 'copy-permalink',
    title: 'Copy GitHub Permalink',
    menu: { menu: 'edit', group: 2 },
    keys: { mac: 'Shift+Cmd+C', linux: 'Ctrl+Shift+C' },
    context: ['line', 'file', 'sheet'],
    when: ['file'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'copy-path',
    title: 'Copy Relative Path',
    menu: { menu: 'edit', group: 2 },
    context: ['file', 'tree', 'reference'],
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'copy-relative-line',
    title: 'Copy Relative Line Number',
    menu: { menu: 'edit', group: 2 },
    keys: { mac: 'Alt+Shift+Cmd+C', linux: 'Ctrl+Alt+Shift+C' },
    context: ['line', 'file'],
    when: ['file'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'find',
    title: 'Find…',
    menu: { menu: 'edit', group: 3, submenu: 'Find' },
    keys: { mac: 'Cmd+F', linux: 'Ctrl+F' },
    when: ['session'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'find-next',
    title: 'Find Next',
    menu: { menu: 'edit', group: 3, submenu: 'Find' },
    keys: { mac: 'Cmd+G', linux: 'Ctrl+G' },
    when: ['session'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'find-previous',
    title: 'Find Previous',
    menu: { menu: 'edit', group: 3, submenu: 'Find' },
    keys: { mac: 'Shift+Cmd+G', linux: 'Ctrl+Shift+G' },
    when: ['session'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'find-selection',
    title: 'Use Selection for Find',
    menu: { menu: 'edit', group: 3, submenu: 'Find' },
    keys: { mac: 'Cmd+E' },
    when: ['session'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'find-match-case',
    title: 'Match Case in Find',
    label: 'Match Case',
    menu: { menu: 'edit', group: 3, submenu: 'Find', subgroup: 1 },
    keys: { mac: 'Alt+Cmd+C' },
    toggle: 'checkbox',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  // View
  {
    id: 'palette',
    title: 'Command Palette…',
    menu: { menu: 'view', group: 0 },
    keys: { mac: 'Cmd+K', linux: 'Ctrl+K', macAlt: ['Shift+Cmd+P'], linuxAlt: ['Ctrl+Shift+P'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-sidebar',
    title: 'Show Sidebar',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar' },
    keys: { mac: 'Ctrl+Cmd+S', linux: 'F9' },
    toggle: 'checkbox',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-overview',
    title: 'Show Overview',
    label: 'Overview',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 1 },
    keys: { mac: 'Cmd+1', linux: 'Ctrl+1' },
    when: ['session', 'pull-request'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-files',
    title: 'Show Files',
    label: 'Files',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 1 },
    keys: { mac: 'Cmd+2', linux: 'Ctrl+2' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-review',
    title: 'Show Review Notes',
    label: 'Review',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 1 },
    keys: { mac: 'Cmd+3', linux: 'Ctrl+3' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-chat',
    title: 'Show Chat',
    label: 'Chat',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 1 },
    keys: { mac: 'Cmd+4', linux: 'Ctrl+4' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-left',
    title: 'Sidebar on the Left',
    label: 'On the Left',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 2 },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sidebar-right',
    title: 'Sidebar on the Right',
    label: 'On the Right',
    menu: { menu: 'view', group: 1, submenu: 'Sidebar', subgroup: 2 },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'flip-sidebar',
    title: 'Move the Sidebar to the Other Side',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'diff-split',
    title: 'Diffs Side by Side',
    label: 'Side by Side',
    menu: { menu: 'view', group: 2, submenu: 'Diff' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'diff-inline',
    title: 'Diffs Inline',
    label: 'Inline',
    menu: { menu: 'view', group: 2, submenu: 'Diff' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'whitespace',
    title: 'Hide Whitespace Changes',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-rendered',
    title: 'Toggle Rendered View',
    label: 'Rendered or Source',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 2 },
    keys: { mac: 'Shift+Cmd+M', linux: 'Ctrl+Shift+M' },
    context: ['file', 'sheet'],
    when: ['file'],
    textConflict: true,
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'toggle-generated',
    title: 'Show Generated Files',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-insights',
    title: 'Show Review Insights',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-diagnostics',
    title: 'Show Diagnostics',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-review-comments',
    title: 'Show Other Reviewers’ Comments',
    menu: { menu: 'view', group: 2, submenu: 'Diff', subgroup: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-terminal',
    title: 'Show Terminal',
    menu: { menu: 'view', group: 3 },
    keys: { mac: 'Ctrl+`', linux: 'Ctrl+`' },
    toggle: 'checkbox',
    keepsInTerminal: true,
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'tree-mode',
    title: 'Changed Files Only',
    menu: { menu: 'view', group: 3 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'order-path',
    title: 'Order Files by Path',
    label: 'Path',
    menu: { menu: 'view', group: 3, submenu: 'Order Files By' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'order-imports',
    title: 'Order Files by Imports',
    label: 'Imports',
    menu: { menu: 'view', group: 3, submenu: 'Order Files By' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'order-calls',
    title: 'Order Files by Calls',
    label: 'Calls',
    menu: { menu: 'view', group: 3, submenu: 'Order Files By' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'order-size',
    title: 'Order Files by Size',
    label: 'Size',
    menu: { menu: 'view', group: 3, submenu: 'Order Files By' },
    toggle: 'radio',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'expand',
    title: 'Expand File',
    menu: { menu: 'view', group: 4 },
    keys: { mac: 'Alt+Cmd+Right', linux: 'Ctrl+Shift+]' },
    context: ['file'],
    when: ['file'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'collapse',
    title: 'Collapse File',
    menu: { menu: 'view', group: 4 },
    keys: { mac: 'Alt+Cmd+Left', linux: 'Ctrl+Shift+[' },
    context: ['file'],
    when: ['file'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  // Go
  {
    id: 'back',
    title: 'Back',
    menu: { menu: 'navigate', group: 0 },
    keys: { mac: 'Cmd+[', linux: 'Alt+Left' },
    when: ['back'],
    textConflict: true,
    windows: ['sheet'],
    handler: 'window',
  },
  {
    id: 'forward',
    title: 'Forward',
    menu: { menu: 'navigate', group: 0 },
    keys: { mac: 'Cmd+]', linux: 'Alt+Right' },
    when: ['forward'],
    textConflict: true,
    windows: ['sheet'],
    handler: 'window',
  },
  {
    id: 'next-hunk',
    title: 'Next Change',
    menu: { menu: 'navigate', group: 1 },
    keys: { mac: 'Cmd+Down', linux: 'Alt+Down', macAlt: ['F7'], linuxAlt: ['F7'] },
    when: ['session'],
    textConflict: true,
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'previous-hunk',
    title: 'Previous Change',
    menu: { menu: 'navigate', group: 1 },
    keys: { mac: 'Cmd+Up', linux: 'Alt+Up', macAlt: ['Shift+F7'], linuxAlt: ['Shift+F7'] },
    when: ['session'],
    textConflict: true,
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'next-file',
    title: 'Next File',
    menu: { menu: 'navigate', group: 1 },
    keys: { mac: 'Alt+Cmd+Down', linux: 'Ctrl+PageDown' },
    when: ['session'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'previous-file',
    title: 'Previous File',
    menu: { menu: 'navigate', group: 1 },
    keys: { mac: 'Alt+Cmd+Up', linux: 'Ctrl+PageUp' },
    when: ['session'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-skip-reviewed',
    title: 'Skip Reviewed Files',
    menu: { menu: 'navigate', group: 1 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'go-to-file',
    title: 'Go to File…',
    menu: { menu: 'navigate', group: 2 },
    keys: { mac: 'Cmd+P', linux: 'Ctrl+P' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'open-definition',
    title: 'Go to Definition',
    menu: { menu: 'navigate', group: 2 },
    keys: { mac: 'Cmd+B', linux: 'Ctrl+B', macAlt: ['F12'], linuxAlt: ['F12'] },
    context: ['line', 'sheet'],
    when: ['file'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'open-type-definition',
    title: 'Go to Type Definition',
    menu: { menu: 'navigate', group: 2 },
    keys: { mac: 'Shift+Cmd+B', linux: 'Ctrl+Shift+B' },
    context: ['line', 'sheet'],
    when: ['file'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'cycle-zone',
    title: 'Next Region',
    menu: { menu: 'navigate', group: 3 },
    keys: { mac: 'Ctrl+Tab', linux: 'F6', macAlt: ['F6'], linuxAlt: ['Ctrl+Tab'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'cycle-zone-back',
    title: 'Previous Region',
    menu: { menu: 'navigate', group: 3 },
    keys: {
      mac: 'Ctrl+Shift+Tab',
      linux: 'Shift+F6',
      macAlt: ['Shift+F6'],
      linuxAlt: ['Ctrl+Shift+Tab'],
    },
    windows: ['main'],
    handler: 'window',
  },
  // Review
  {
    id: 'toggle-reviewed',
    title: 'File Reviewed',
    menu: { menu: 'review', group: 0 },
    keys: { mac: 'Cmd+D', linux: 'Ctrl+D' },
    toggle: 'checkbox',
    context: ['file', 'tree'],
    when: ['file'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'save-progress',
    title: 'Save Progress',
    menu: { menu: 'review', group: 0 },
    keys: { mac: 'Cmd+S', linux: 'Ctrl+S' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'undo-save-progress',
    title: 'Remove Last Saved Progress',
    menu: { menu: 'review', group: 0 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'range-since-saved',
    title: 'Show Changes Since Saved Progress',
    label: 'Since Last Saved Progress',
    menu: { menu: 'review', group: 1, submenu: 'Review Range' },
    toggle: 'radio',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'range-whole',
    title: 'Show the Whole Change',
    label: 'Whole Change',
    menu: { menu: 'review', group: 1, submenu: 'Review Range' },
    toggle: 'radio',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'stage',
    title: 'Add Note',
    menu: { menu: 'note', group: 0 },
    keys: { mac: 'Cmd+N', linux: 'Ctrl+N' },
    context: ['line', 'file', 'sheet'],
    when: ['diff-target'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'add-suggestion',
    title: 'Add Suggestion…',
    menu: { menu: 'review', group: 2 },
    keys: { mac: 'Alt+Cmd+E', linux: 'Ctrl+Shift+E' },
    context: ['line', 'sheet'],
    when: ['diff-target', 'suggestion-target'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'peek',
    title: 'Show Callers',
    menu: { menu: 'navigate', group: 2 },
    keys: { mac: 'Cmd+I', linux: 'Ctrl+I' },
    context: ['line'],
    when: ['file'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'suggest-rename',
    title: 'Suggest Rename…',
    menu: { menu: 'analyze', group: 1 },
    keys: { mac: 'F2', linux: 'F2' },
    context: ['line', 'sheet'],
    when: ['rename-target'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'flow',
    title: 'Show Control Flow',
    menu: { menu: 'analyze', group: 0 },
    keys: { mac: 'Shift+Cmd+I', linux: 'Ctrl+Shift+I' },
    context: ['line'],
    when: ['file'],
    windows: ['main'],
    handler: 'window',
  },

  {
    id: 'open-in-editor',
    title: 'Open in Editor',
    menu: { menu: 'file', group: 2 },
    keys: { mac: 'Alt+Cmd+O', linux: 'Ctrl+Shift+O' },
    context: ['line', 'file', 'tree', 'note'],
    when: ['file'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'open-in-sheet',
    title: 'Open in Sheet',
    menu: { menu: 'file', group: 2 },
    keys: { mac: 'Cmd+Return', linux: 'Ctrl+Return' },
    context: ['line', 'file', 'tree', 'reference'],
    when: ['session'],
    textConflict: true,
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'open-description-in-sheet',
    title: 'Open Description in Sheet',
    menu: { menu: 'file', group: 2 },
    when: ['session', 'pull-request'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'editor-settings',
    title: 'Editor Settings…',
    menu: { menu: 'app', group: 1 },
    linuxMenu: { menu: 'edit', group: 9 },
    windows: everywhere(),
    handler: 'main',
  },
  {
    id: 'open-review-edits',
    title: 'Open Review Edits',
    label: 'Open in Editor',
    menu: { menu: 'review', group: 2, submenu: 'Review Edits' },
    context: ['line', 'file', 'tree'],
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'harvest-review-edits',
    title: 'Turn Review Edits into Suggestions…',
    label: 'Turn into Suggestions…',
    menu: { menu: 'review', group: 2, submenu: 'Review Edits' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'discard-review-edits',
    title: 'Discard Review Edits…',
    label: 'Discard…',
    menu: { menu: 'review', group: 2, submenu: 'Review Edits', subgroup: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'open-permalink',
    title: 'Open on GitHub',
    menu: { menu: 'file', group: 2 },
    context: ['line', 'file', 'sheet'],
    when: ['file'],
    windows: ['main', 'sheet'],
    handler: 'window',
  },
  {
    id: 'commit-pairs',
    title: 'Filter by Commit…',
    menu: { menu: 'review', group: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-show',
    title: 'Show Note in Diff',
    label: 'Show in Diff',
    menu: { menu: 'note', group: 1 },
    inPlace: { area: 'Review notes', keys: ['Return'] },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-edit',
    title: 'Edit Note…',
    label: 'Edit…',
    menu: { menu: 'note', group: 1 },
    inPlace: { area: 'Review notes', keys: ['Space'] },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-withdraw',
    title: 'Withdraw Note',
    label: 'Withdraw',
    checkedNames: { title: 'Restore Note', label: 'Restore' },
    inPlace: { area: 'Review notes', keys: ['Delete'] },
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-delete',
    title: 'Delete Note',
    label: 'Delete',
    menu: { menu: 'note', group: 6 },
    inPlace: { area: 'Review notes', keys: ['Shift+Delete'] },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'undo-delete-note',
    title: 'Undo Delete Note',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-blocking',
    title: 'Mark Note as Blocking',
    label: 'Mark as Blocking',
    checkedNames: { title: 'Mark Note as Not Blocking', label: 'Mark as Not Blocking' },
    menu: { menu: 'note', group: 2, submenu: 'Label', subgroup: 1 },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-change-label',
    title: 'Change Note Label…',
    label: 'Change Label…',
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-addressed',
    title: 'Mark Note as Addressed',
    label: 'Mark as Addressed',
    checkedNames: { title: 'Mark Note as Not Addressed', label: 'Mark as Not Addressed' },
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-status-open',
    title: 'Set Note Status to Open',
    label: 'Open',
    menu: { menu: 'note', group: 2, submenu: 'Status' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-status-addressed',
    title: 'Set Note Status to Addressed',
    label: 'Addressed',
    menu: { menu: 'note', group: 2, submenu: 'Status', subgroup: 1 },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-status-withdrawn',
    title: 'Set Note Status to Withdrawn',
    label: 'Withdrawn',
    menu: { menu: 'note', group: 2, submenu: 'Status', subgroup: 1 },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-issue',
    title: 'Set Note Label to Issue',
    label: 'Issue',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-suggestion',
    title: 'Set Note Label to Suggestion',
    label: 'Suggestion',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-question',
    title: 'Set Note Label to Question',
    label: 'Question',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-nitpick',
    title: 'Set Note Label to Nitpick',
    label: 'Nitpick',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-thought',
    title: 'Set Note Label to Thought',
    label: 'Thought',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-smell',
    title: 'Set Note Label to Smell',
    label: 'Smell',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-praise',
    title: 'Set Note Label to Praise',
    label: 'Praise',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-note',
    title: 'Set Note Label to Note',
    label: 'Note',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-todo',
    title: 'Set Note Label to Todo',
    label: 'Todo',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-label-chore',
    title: 'Set Note Label to Chore',
    label: 'Chore',
    menu: { menu: 'note', group: 2, submenu: 'Label' },
    toggle: 'checkbox',
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-move-up',
    title: 'Move Note Up',
    label: 'Move Up',
    menu: { menu: 'note', group: 3 },
    icon: 'arrow-up',
    inPlace: { area: 'Review notes', keys: ['Alt+Up'] },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-move-down',
    title: 'Move Note Down',
    label: 'Move Down',
    menu: { menu: 'note', group: 3 },
    icon: 'arrow-down',
    inPlace: { area: 'Review notes', keys: ['Alt+Down'] },
    context: ['note'],
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'autoedit-note',
    title: 'Autoedit Note Draft',
    label: 'Autoedit Draft',
    menu: { menu: 'note', group: 0 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-select-all',
    title: 'Select All Notes',
    label: 'Select All',
    menu: { menu: 'note', group: 4 },
    inPlace: { area: 'Review notes', keys: ['Cmd+A'], linuxKeys: ['Ctrl+A'] },
    when: ['note-item'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'toggle-closed-notes',
    title: 'Show Closed Notes',
    menu: { menu: 'note', group: 5 },
    toggle: 'checkbox',
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-move',
    title: 'Next or Previous Note',
    inPlace: { area: 'Review notes', keys: ['Up', 'Down'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-extend-selection',
    title: 'Select the Next or Previous Note Too',
    inPlace: { area: 'Review notes', keys: ['Shift+Up', 'Shift+Down'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'note-clear-selection',
    title: 'Clear the Note Selection',
    inPlace: { area: 'Review notes', keys: ['Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'suggestion-move',
    title: 'Move a Suggestion Up or Down from Its Handle',
    inPlace: { area: 'Review notes', keys: ['Alt+Up', 'Alt+Down'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'reload-review',
    title: 'Reload Review',
    menu: { menu: 'file', group: 1 },
    keys: { mac: 'Cmd+R', linux: 'Ctrl+R' },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'stop',
    title: 'Stop',
    menu: { menu: 'file', group: 1 },
    keys: { mac: 'Cmd+.' },
    when: ['busy'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'run-setup',
    title: 'Run Setup',
    menu: { menu: 'review', group: 3, submenu: 'Checkout' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'edit-setup-command',
    title: 'Edit Setup Command…',
    menu: { menu: 'review', group: 3, submenu: 'Checkout' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'restart-language-servers',
    title: 'Restart Language Servers',
    menu: { menu: 'review', group: 3, submenu: 'Checkout' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  // Chat
  {
    id: 'chat',
    title: 'Focus Chat',
    menu: { menu: 'chat', group: 0 },
    keys: { mac: 'Cmd+L', linux: 'Ctrl+L' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'add-to-chat',
    title: 'Add to Chat',
    menu: { menu: 'chat', group: 0 },
    keys: { mac: 'Cmd+>', linux: 'Ctrl+>' },
    context: ['line', 'file', 'tree', 'note'],
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'previous-message',
    title: 'Previous Chat Message',
    label: 'Previous Message',
    menu: { menu: 'chat', group: 0 },
    keys: { mac: 'Ctrl+Cmd+Up', linux: 'Alt+Shift+Up' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'next-message',
    title: 'Next Chat Message',
    label: 'Next Message',
    menu: { menu: 'chat', group: 0 },
    keys: { mac: 'Ctrl+Cmd+Down', linux: 'Alt+Shift+Down' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'summarize',
    title: 'Summarize Change',
    menu: { menu: 'chat', group: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'abstract',
    title: 'Abstract of the Change',
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review',
    title: 'Review Change',
    menu: { menu: 'chat', group: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-paths',
    title: 'Review Only Some Paths…',
    label: 'Only Some Paths…',
    menu: { menu: 'chat', group: 1, submenu: 'Review With' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-fresh',
    title: 'Review Again (Fresh Run)',
    label: 'Fresh Run',
    menu: { menu: 'chat', group: 1, submenu: 'Review With' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-no-verify',
    title: 'Review Without Verification',
    label: 'No Verification Pass',
    menu: { menu: 'chat', group: 1, submenu: 'Review With' },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-effort-low',
    title: 'Review with Low Effort',
    label: 'Low Effort',
    menu: { menu: 'chat', group: 1, submenu: 'Review With', subgroup: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-effort-medium',
    title: 'Review with Medium Effort',
    label: 'Medium Effort',
    menu: { menu: 'chat', group: 1, submenu: 'Review With', subgroup: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'review-effort-high',
    title: 'Review with High Effort',
    label: 'High Effort',
    menu: { menu: 'chat', group: 1, submenu: 'Review With', subgroup: 1 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'compact-chat',
    title: 'Compact Chat',
    menu: { menu: 'chat', group: 2 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'clear-queue',
    title: 'Clear Chat Queue',
    label: 'Clear Queue',
    menu: { menu: 'chat', group: 2 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'clear-chat',
    title: 'Clear Chat…',
    menu: { menu: 'chat', group: 2 },
    when: ['session'],
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'help',
    title: 'Chat Commands',
    menu: { menu: 'chat', group: 3 },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'chat-ask',
    title: 'Ask, or Run a Chat Command',
    inPlace: { area: 'Chat', keys: ['Return'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'chat-back',
    title: 'Back to the Diff',
    inPlace: { area: 'Chat', keys: ['Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'chat-pills',
    title: 'Move Between Citations and Answer Buttons',
    inPlace: { area: 'Chat', keys: ['Up', 'Down'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'chat-chips',
    title: 'Select the Context Chip Beside the Caret',
    inPlace: { area: 'Chat', keys: ['Left', 'Right'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'chat-complete',
    title: 'Choose a Chat Command from the List After /',
    inPlace: { area: 'Chat', keys: ['Up', 'Down', 'Tab', 'Return', 'Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'emoji-complete',
    title: 'Choose an Emoji from the List After :name',
    inPlace: { area: 'Review notes', keys: ['Up', 'Down', 'Tab', 'Return', 'Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'close-portal',
    title: 'Close Callers or Flow',
    inPlace: { area: 'Portals', keys: ['Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'portal-walk',
    title: 'Walk Callers or Flow Steps',
    inPlace: { area: 'Portals', keys: ['Up', 'Down', 'Return'] },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'sheet-cursor',
    title: 'Move the Sheet’s Line Cursor',
    inPlace: { area: 'Sheets', keys: ['Up', 'Down', 'Home', 'End'] },
    windows: ['sheet'],
    handler: 'window',
  },
  {
    id: 'list-move',
    title: 'Move in the File Tree, Palette and Open Panel',
    inPlace: { area: 'Files and lists', keys: ['Up', 'Down', 'Return', 'Escape'] },
    windows: ['main'],
    handler: 'window',
  },
  // Help
  {
    id: 'shortcuts',
    title: 'Keyboard Shortcuts',
    menu: { menu: 'help', group: 0 },
    keys: { linux: 'Ctrl+?' },
    windows: ['main'],
    handler: 'window',
  },
  {
    id: 'github-home',
    title: 'beuve on GitHub',
    menu: { menu: 'help', group: 1 },
    windows: everywhere(),
    handler: 'main',
  },
  {
    id: 'show-log',
    title: 'Show Log File',
    menu: { menu: 'help', group: 2, submenu: 'Troubleshooting' },
    windows: everywhere(),
    handler: 'main',
  },
  {
    id: 'reset-database',
    title: 'Reset Database…',
    menu: { menu: 'help', group: 2, submenu: 'Troubleshooting' },
    windows: everywhere(),
    handler: 'main',
  },
] as const satisfies readonly CatalogCommand[]);

/** Every catalog command id. */
export type CommandId = (typeof entries)[number]['id'];

/**
 * Every command beuve has, once (ADR 0068): menu place, keys, context menus, enablement and the
 * windows it runs in. Main builds the menu bar and context menus from it; the renderer's palette,
 * shortcuts window and `/help` read it with `src/ui/command-registry.ts`, which says what each id
 * does there. Data only.
 */
export const commandCatalog: readonly (CatalogCommand & { readonly id: CommandId })[] = entries;

function everywhere(): readonly WindowKind[] {
  return ['main', 'sheet', 'settings'];
}
