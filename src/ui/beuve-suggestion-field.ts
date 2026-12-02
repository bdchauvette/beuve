import { css, html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import type { UraAnchorView, UraSuggestionDraftView } from '#contract/ipc-contract.ts';

import type * as SuggestionEditorModule from './create-suggestion-editor.ts';
import type { SuggestionEditor } from './create-suggestion-editor.ts';
import { describeSuggestionLines } from './describe-suggestion-lines.ts';
import { displayIcon } from './display-icon.ts';
import { formatControlStyles } from './format-control-styles.ts';
import { inPlaceShortcutOf } from './in-place-shortcut-of.ts';
import { isOnNoteLines } from './is-on-note-lines.ts';
import { isSuggestionUnchanged } from './is-suggestion-unchanged.ts';
import { keyPlatformOf } from './key-platform-of.ts';
import { loadTokenMarks } from './load-token-marks.ts';
import { pathText } from './path-text.ts';
import { badgeStyles } from './primitives/badge-styles.ts';
import { buttonStyles } from './primitives/button-styles.ts';
import type { SuggestionFieldView } from './suggestion-field-view.ts';
import type { SuggestionFieldMove } from './suggestion-fields-after-move.ts';
import { withShortcut } from './with-shortcut.ts';

/**
 * `beuve-suggestion-lines`: a field asks for the text its lines have at a head, to start from it.
 * A container answers with `respond`; `undefined` when the lines can't be read.
 */
export interface SuggestionLinesRequestDetail {
  readonly headSha: string;
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly respond: (text: Promise<string | undefined>) => void;
}

/** `beuve-suggestion-field-remove`: the field's Remove, naming its key. */
export interface SuggestionFieldKeyDetail {
  readonly key: string;
}

/**
 * `beuve-suggestion-field-move`: the reviewer moved a field, a step from its handle or by dropping
 * it beside another of the same list. The list's owner reorders its fields
 * (`suggestionFieldsAfterMove`).
 */
export interface SuggestionFieldMoveDetail {
  readonly move: SuggestionFieldMove;
}

/** Where the field is: reading its lines, loading its editor, editing, or unable to read them. */
type Phase = 'reading' | 'opening' | 'ready';

/**
 * One suggestion of a note (ADR 0162 and its amendment "Header strip and reordering"): one
 * bordered box, a header strip over a CodeMirror field (`createSuggestionEditor`, a lazy chunk)
 * highlighted by beuve's own highlighter (`loadTokenMarks`). The strip holds a drag handle, the
 * field's `path:Lstart–end` ("These lines" on the note's own {@link anchor} lines), why it is
 * outdated if it is, and Remove (×); focus anywhere in the box outlines it. The strip drags the
 * field among its siblings under a private drag type, showing a bar where it would land, and ⌥↑/⌥↓
 * on the strip move it a step (in-place keys, `suggestion-move`); either asks the list's owner
 * with `beuve-suggestion-field-move`. A field without a `replacement` starts from the current text
 * of its lines, which it asks its container for (`beuve-suggestion-lines`). The text is the
 * field's own until {@link draft} reads it; a field moved out of the document and back keeps it,
 * and one moved within it (a reorder) keeps its editor. Its editor is contenteditable, so it
 * reports `text-focus` as every text field does. Presentational: also emits
 * `beuve-suggestion-field-remove`, `beuve-suggestion-field-save` (⌘/Ctrl+Return),
 * `beuve-suggestion-field-cancel` (Escape) and `beuve-suggestion-field-edit` (its text changed
 * after it opened, which ends an autoedit's undo). While its text is exactly its lines at the
 * head, the strip shows a muted "Unchanged" badge, which is also the editor's accessible description
 * (amendment "Unchanged suggestions"); it reads the head's lines for that even when it starts from
 * a replacement.
 */
@customElement('beuve-suggestion-field')
export class BeuveSuggestionField extends LitElement {
  static override styles = [
    badgeStyles,
    buttonStyles,
    formatControlStyles,
    css`
      :host {
        display: block;
      }

      /* One box: the strip, then the code, inside one border that focus outlines whole. */
      .box {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        border: var(--beuve-border-width) solid var(--beuve-border);
        border-radius: var(--beuve-radius-small);
        background: var(--beuve-code-bg);
      }

      .box:focus-within {
        border-color: var(--beuve-accent);
      }

      .box.dragging {
        opacity: 0.5;
      }

      /*
       * Where a dragged field lands: a bar in the gap before or after this one, as the notes list
       * draws it (ADR 0144). Both forms part their fields by --beuve-space-3.
       */
      .box.drop-before::before,
      .box.drop-after::after {
        content: '';
        position: absolute;
        inset-inline: calc(-1 * var(--beuve-border-width));
        block-size: var(--beuve-border-width-thick);
        border-radius: var(--beuve-radius-small);
        background: var(--beuve-accent);
        pointer-events: none;
      }

      .box.drop-before::before {
        inset-block-start: calc(
          -0.5 *
            (var(--beuve-space-3) + var(--beuve-border-width-thick)) - var(--beuve-border-width)
        );
      }

      .box.drop-after::after {
        inset-block-end: calc(
          -0.5 *
            (var(--beuve-space-3) + var(--beuve-border-width-thick)) - var(--beuve-border-width)
        );
      }

      /* The first field sits --beuve-space-2 under the note's body in both forms. */
      :host(:first-child) .box.drop-before::before {
        inset-block-start: calc(
          -0.5 *
            (var(--beuve-space-2) + var(--beuve-border-width-thick)) - var(--beuve-border-width)
        );
      }

      .strip {
        display: flex;
        align-items: center;
        gap: var(--beuve-space-1);
        min-inline-size: 0;
        padding-inline: var(--beuve-space-0-5);
        border-block-end: var(--beuve-border-width) solid var(--beuve-border);
        border-start-start-radius: calc(var(--beuve-radius-small) - var(--beuve-border-width));
        border-start-end-radius: calc(var(--beuve-radius-small) - var(--beuve-border-width));
        background: var(--beuve-code-header-bg);
        font: var(--beuve-font-small);
        color: var(--beuve-text-muted);
        cursor: grab;
      }

      .strip > .button {
        flex: none;
      }

      .grip {
        cursor: grab;
      }

      .grip svg {
        inline-size: var(--beuve-size-icon-small);
        block-size: var(--beuve-size-icon-small);
      }

      .where {
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font: var(--beuve-font-code);
        font-size: var(--beuve-font-size-caption);
      }

      .outdated {
        flex: none;
        font-size: var(--beuve-font-size-caption);
        color: var(--beuve-warn);
      }

      .unchanged {
        flex: none;
      }

      .spacer {
        flex: 1;
      }

      .notice,
      .status {
        padding: var(--beuve-space-1) var(--beuve-space-2);
        font: var(--beuve-font-small);
        color: var(--beuve-text-muted);
      }

      .notice {
        color: var(--beuve-danger);
      }
    `,
  ];

  private editor: SuggestionEditor | undefined;
  /** The field's text while it has no editor: where it starts, or what it held when moved out. */
  private text: string | undefined;
  /** The text of the field's lines at the note's head, once read; `''` for an insertion. */
  private head: string | undefined;
  private isReadingHead = false;
  private isOpening = false;
  private isFocusWanted = false;
  /** The latest text to highlight, while a frame to highlight it is pending. */
  private pendingHighlight: string | undefined;

  private readonly onRemove = (): void => {
    this.emit('beuve-suggestion-field-remove');
  };

  /** ⌥↑/⌥↓ on the strip move the field a step; CodeMirror never sees them (ADR 0068). */
  private readonly onStripKeyDown = (event: KeyboardEvent): void => {
    const step = ({ ArrowUp: -1, ArrowDown: 1 } as const)[event.key];
    if (step === undefined || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const key = this.field?.key;
    if (key === undefined) {
      return;
    }
    this.emitMove({ kind: 'step', key, step });
    // A reorder may move this field in the document, which takes the focus from its handle.
    requestAnimationFrame(() => {
      this.renderRoot.querySelector<HTMLButtonElement>('.grip')?.focus();
    });
  };

  private readonly onDragStart = (event: DragEvent): void => {
    event.stopPropagation();
    const key = this.field?.key;
    const box = this.renderRoot.querySelector('.box');
    if (box === null || key === undefined || event.dataTransfer === null) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(dragType, key);
    const rect = box.getBoundingClientRect();
    event.dataTransfer.setDragImage(box, event.clientX - rect.left, event.clientY - rect.top);
    drag.source = this;
    this.isDragging = true;
  };

  private readonly onDragEnd = (event: DragEvent): void => {
    event.stopPropagation();
    this.isDragging = false;
    if (drag.source === this) {
      drag.source = undefined;
    }
    drag.target?.clearDrop();
  };

  /** Over a sibling field, the bar shows on the nearer side of it; anything else isn't taken. */
  private readonly onDragOver = (event: DragEvent): void => {
    const { source } = drag;
    if (
      source === undefined ||
      event.dataTransfer?.types.includes(dragType) !== true ||
      source.parentElement !== this.parentElement
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (source === this) {
      this.clearDrop();
      return;
    }
    const box = event.currentTarget as Element;
    const rect = box.getBoundingClientRect();
    let side: DropSide = 'after';
    if (event.clientY < rect.top + rect.height / 2) {
      side = 'before';
    }
    if (drag.target !== this) {
      drag.target?.clearDrop();
      drag.target = this;
    }
    this.dropSide = side;
  };

  private readonly onDragLeave = (event: DragEvent): void => {
    const box = event.currentTarget as Element;
    if (!(event.relatedTarget instanceof Node) || !box.contains(event.relatedTarget)) {
      this.clearDrop();
    }
  };

  private readonly onDrop = (event: DragEvent): void => {
    const { source } = drag;
    if (source === undefined || event.dataTransfer?.types.includes(dragType) !== true) {
      return;
    }
    const side = this.dropSide;
    const targetKey = this.field?.key;
    event.preventDefault();
    event.stopPropagation();
    this.clearDrop();
    const key = source.field?.key;
    if (side === undefined || key === undefined || targetKey === undefined || source === this) {
      return;
    }
    this.emitMove({ kind: 'beside', key, targetKey, side });
  };

  /** The suggestion this field shows; its `key` must not change while the field lives. */
  @property({ attribute: false }) accessor field: SuggestionFieldView | undefined;
  /** The note's anchor: a field on exactly its lines doesn't name them again. */
  @property({ attribute: false }) accessor anchor: UraAnchorView | undefined;

  @state() accessor phase: Phase = 'opening';
  /** Why the field started empty, when its lines couldn't be read. */
  @state() accessor notice = '';
  /** Whether this field is being dragged. */
  @state() accessor isDragging = false;
  /** Where a field dragged over this one would land; absent while none is. */
  @state() accessor dropSide: DropSide | undefined;
  /** Whether the text is exactly its lines at the head, so saving would leave it out. */
  @state() accessor isUnchanged = false;

  /** Reads the field's starting text if it has none, then builds its editor. */
  private async open(): Promise<void> {
    const { field } = this;
    if (field === undefined || this.editor !== undefined || this.isOpening || !this.isConnected) {
      return;
    }
    this.isOpening = true;
    try {
      this.text ??= await this.startingText(field);
      this.readHead(field);
      this.phase = 'opening';
      const module = await loadEditorModule();
      const parent = this.renderRoot.querySelector<HTMLElement>('.editor');
      if (parent === null || !this.isStillConnected() || !(this.renderRoot instanceof ShadowRoot)) {
        return;
      }
      this.editor = module.createSuggestionEditor({
        parent,
        root: this.renderRoot,
        text: this.text,
        label: describeSuggestionLines(field).name,
        describedBy: unchangedId,
        onSave: (): void => {
          this.emit('beuve-suggestion-field-save');
        },
        onCancel: (): void => {
          this.emit('beuve-suggestion-field-cancel');
        },
        onChange: (text): void => {
          if (this.editor !== undefined) {
            this.emit('beuve-suggestion-field-edit');
          }
          this.compareWithHead();
          this.scheduleHighlight(text);
        },
      });
      this.phase = 'ready';
      if (this.isFocusWanted) {
        this.isFocusWanted = false;
        this.editor.focus();
      }
    } finally {
      this.isOpening = false;
    }
  }

  /** Whether the field is in the document, read again after an `await`. */
  private isStillConnected(): boolean {
    return this.isConnected;
  }

  /** The field's replacement, nothing for an insertion, or its lines' text from the container. */
  private async startingText(field: SuggestionFieldView): Promise<string> {
    if (field.replacement !== undefined) {
      return field.replacement;
    }
    const { startLine, endLine } = field;
    if (endLine === startLine - 1) {
      return '';
    }
    this.phase = 'reading';
    const text = await this.readLines(field);
    if (text === undefined) {
      this.notice = 'beuve could not read these lines, so the field starts empty.';
      return '';
    }
    this.head = text;
    return text;
  }

  /**
   * The text of the field's lines at its head, to tell whether the field changes them (amendment
   * "Unchanged suggestions"). A field that started from them has it already; one that started from
   * a stored or autoedited replacement asks once, without holding its editor back.
   */
  private readHead(field: SuggestionFieldView): void {
    if (this.head !== undefined || this.isReadingHead) {
      return;
    }
    if (field.endLine === field.startLine - 1) {
      this.head = '';
      return;
    }
    this.isReadingHead = true;
    void this.readLines(field).then((text) => {
      this.isReadingHead = false;
      this.head = text;
      this.compareWithHead();
    });
  }

  /** Asks the container for the text of the field's lines at its head (`beuve-suggestion-lines`). */
  private async readLines(field: SuggestionFieldView): Promise<string | undefined> {
    const { headSha, path, startLine, endLine } = field;
    let answer: Promise<string | undefined> | undefined;
    const detail: SuggestionLinesRequestDetail = {
      headSha,
      path,
      startLine,
      endLine,
      respond: (text): void => {
        answer = text;
      },
    };
    this.dispatchEvent(
      new CustomEvent('beuve-suggestion-lines', { detail, bubbles: true, composed: true }),
    );
    return answer;
  }

  /** Updates the Unchanged tag from the text as it is now: one string comparison. */
  private compareWithHead(): void {
    const { field, head } = this;
    const text = this.editor?.text() ?? this.text;
    if (field === undefined || head === undefined || text === undefined) {
      this.isUnchanged = false;
      return;
    }
    const lineCount = field.endLine - field.startLine + 1;
    this.isUnchanged = isSuggestionUnchanged({ text, head, lineCount });
  }

  /** Highlights the latest text once a frame, so typing never waits for the highlighter. */
  private scheduleHighlight(text: string): void {
    const isScheduled = this.pendingHighlight !== undefined;
    this.pendingHighlight = text;
    if (isScheduled) {
      return;
    }
    requestAnimationFrame(() => {
      const latest = this.pendingHighlight;
      this.pendingHighlight = undefined;
      const path = this.field?.path;
      if (latest === undefined || path === undefined) {
        return;
      }
      void loadTokenMarks({ path, text: latest }).then((marks) => {
        this.editor?.mark(marks, latest);
      });
    });
  }

  private emitMove(move: SuggestionFieldMove): void {
    const detail: SuggestionFieldMoveDetail = { move };
    this.dispatchEvent(
      new CustomEvent('beuve-suggestion-field-move', { detail, bubbles: true, composed: true }),
    );
  }

  private emit(name: string): void {
    const key = this.field?.key;
    if (key === undefined) {
      return;
    }
    const detail: SuggestionFieldKeyDetail = { key };
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  /** Takes the drop bar away. */
  clearDrop(): void {
    this.dropSide = undefined;
    if (drag.target === this) {
      drag.target = undefined;
    }
  }

  /** The suggestion as the note will carry it; `undefined` while its lines are still being read. */
  draft(): UraSuggestionDraftView | undefined {
    const { field } = this;
    const text = this.editor?.text() ?? this.text;
    if (field === undefined || text === undefined) {
      return undefined;
    }
    const { id, path, startLine, endLine } = field;
    return { ...(id !== undefined && { id }), path, startLine, endLine, replacement: text };
  }

  /** Focuses the editor, once it exists. */
  override focus(): void {
    if (this.editor === undefined) {
      this.isFocusWanted = true;
      return;
    }
    this.editor.focus();
  }

  override connectedCallback(): void {
    // eslint-disable-next-line wc/guard-super-call -- LitElement implements it.
    super.connectedCallback();
    if (this.hasUpdated) {
      this.requestUpdate();
    }
  }

  /**
   * CodeMirror is torn down outside the document; its text stays for when the field is back. A
   * field moved within the document (its list reordered) is back before the microtask, and keeps
   * its editor, undo history included.
   */
  override disconnectedCallback(): void {
    // eslint-disable-next-line wc/guard-super-call -- LitElement implements it.
    super.disconnectedCallback();
    this.isDragging = false;
    this.clearDrop();
    queueMicrotask(() => {
      if (this.isConnected || this.editor === undefined) {
        return;
      }
      this.text = this.editor.text();
      this.editor.destroy();
      this.editor = undefined;
      this.phase = 'opening';
    });
  }

  override render(): TemplateResult {
    const { field } = this;
    if (field === undefined) {
      return html``;
    }
    const labels = describeSuggestionLines(field);
    const classes = ['box', this.isDragging && 'dragging', this.dropSide && `drop-${this.dropSide}`]
      .filter((name) => typeof name === 'string')
      .join(' ');
    return html`<div
      class=${classes}
      @dragover=${this.onDragOver}
      @dragleave=${this.onDragLeave}
      @drop=${this.onDrop}
    >
      <div
        class="strip"
        draggable="true"
        @dragstart=${this.onDragStart}
        @dragend=${this.onDragEnd}
        @keydown=${this.onStripKeyDown}
      >
        <button
          class="button icon small grip"
          type="button"
          aria-label=${`Move ${labels.phrase}`}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          title=${withShortcut({ label: 'Drag to move', shortcut: moveKeys() })}
        >
          ${displayIcon('grip')}
        </button>
        ${
          isOnNoteLines(field, this.anchor)
            ? html`<span class="where">These lines</span>`
            : html`<span class="where" title=${labels.heading}>${pathText(labels.heading)}</span>`
        }
        ${field.outdated === undefined ? nothing : html`<span class="outdated">${field.outdated}</span>`}
        ${
          this.isUnchanged
            ? html`<span
                class="badge unchanged"
                id=${unchangedId}
                title="Same as these lines at the head: saving leaves this suggestion out"
                >Unchanged</span
              >`
            : nothing
        }
        <span class="spacer"></span>
        <button
          class="button icon small"
          type="button"
          aria-label=${`Remove ${labels.phrase}`}
          title="Remove"
          @click=${this.onRemove}
        >
          ×
        </button>
      </div>
      ${this.notice === '' ? nothing : html`<div class="notice" role="alert">${this.notice}</div>`}
      ${
        this.phase === 'ready'
          ? nothing
          : html`<div class="status">
              ${this.phase === 'reading' ? 'Reading the lines…' : 'Opening…'}
            </div>`
      }
      <div class="editor"></div>
    </div>`;
  }

  protected override updated(): void {
    void this.open();
  }
}

/** The Unchanged tag's id: the editor's accessible description names it while it shows. */
const unchangedId = 'unchanged';

/** Which side of a field a dragged one lands on. */
type DropSide = 'before' | 'after';

/** The drag data's type: the dragged field's key, which no text field and no notes list takes. */
const dragType = 'application/x-beuve-suggestion-field';

/** The field being dragged, and the one showing where it would land, while a drag runs. */
interface FieldDrag {
  source: BeuveSuggestionField | undefined;
  target: BeuveSuggestionField | undefined;
}

const drag: FieldDrag = { source: undefined, target: undefined };

const shared: { module: Promise<typeof SuggestionEditorModule> | undefined } = {
  module: undefined,
};

/** `⌥↑ ⌥↓` or `Alt+↑ Alt+↓`, from the catalog, for the handle's tooltip. */
function moveKeys(): string {
  return inPlaceShortcutOf('suggestion-move', keyPlatformOf(navigator.platform));
}

/** CodeMirror and the field's setup, a lazy chunk loaded by the first suggestion field. */
async function loadEditorModule(): Promise<typeof SuggestionEditorModule> {
  shared.module ??= import('./create-suggestion-editor.ts');
  return shared.module;
}

declare global {
  interface HTMLElementTagNameMap {
    'beuve-suggestion-field': BeuveSuggestionField;
  }
}
