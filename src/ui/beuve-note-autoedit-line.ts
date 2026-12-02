import { css, html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import type { BeuveNoteAutoedit, NoteAutoeditResult } from './beuve-note-autoedit.ts';
import { describeAutoeditResult } from './describe-autoedit-result.ts';
import { buttonStyles } from './primitives/button-styles.ts';

/**
 * A note form's ✨ Autoedit result line (ADR 0125, amendment "Autoedit: body and suggestions"),
 * placed inside the `<form>` above its action row, so the row never changes. It shows what the
 * form's `beuve-note-autoedit` reports (`beuve-note-autoedit-result`, {@link NoteAutoeditResult}):
 * Autoediting… while a request runs; "Autoedited", what main left out and why, and a small
 * bordered Undo at the line's end while the undo is offered; and a failure in the same place. Empty, it takes no room; its live region stays, so screen readers
 * hear each result once.
 */
@customElement('beuve-note-autoedit-line')
export class BeuveNoteAutoeditLine extends LitElement {
  static override styles = [
    buttonStyles,
    css`
      :host {
        display: block;
      }

      /* The text wraps in its own column, and Undo stays at the line's end, beside its first line. */
      .line {
        display: flex;
        align-items: flex-start;
        gap: var(--beuve-space-2);
        font: var(--beuve-font-small);
        color: var(--beuve-text-muted);
      }

      .text {
        flex: 1;
        min-inline-size: 0;
        align-self: center;
      }

      .line > .button {
        flex: none;
      }

      .line.shown {
        margin-block-start: var(--beuve-space-1);
      }

      .error {
        overflow-wrap: anywhere;
        color: var(--beuve-danger);
      }
    `,
  ];

  private form: HTMLFormElement | undefined;
  /** The button whose result this shows, which Undo asks. */
  private source: BeuveNoteAutoedit | undefined;

  private readonly onResult = (event: Event): void => {
    this.source = event.target as BeuveNoteAutoedit;
    this.result = (event as CustomEvent<NoteAutoeditResult>).detail;
  };

  private readonly onUndo = (): void => {
    this.source?.undo();
  };

  @state() accessor result: NoteAutoeditResult = { isAutoediting: false, error: '' };

  override connectedCallback(): void {
    // eslint-disable-next-line wc/guard-super-call -- LitElement implements it.
    super.connectedCallback();
    this.form = this.closest('form') ?? undefined;
    this.form?.addEventListener('beuve-note-autoedit-result', this.onResult);
  }

  override disconnectedCallback(): void {
    // eslint-disable-next-line wc/guard-super-call -- LitElement implements it.
    super.disconnectedCallback();
    this.form?.removeEventListener('beuve-note-autoedit-result', this.onResult);
    this.form = undefined;
  }

  override render(): TemplateResult {
    const { isAutoediting, dropped, error } = this.result;
    const isShown = isAutoediting || dropped !== undefined || error !== '';
    return html`<div class="line ${isShown ? 'shown' : ''}">
      <span class="text">
        <span role="status">${statusFrom(this.result)}</span>
        ${error === '' ? nothing : html`<span class="error" role="alert">${error}</span>`}
      </span>
      ${
        dropped === undefined
          ? nothing
          : html`<button
              class="button small"
              type="button"
              aria-label="Undo autoedit"
              title="Put the body and suggestions back as they were before the autoedit"
              @click=${this.onUndo}
            >
              Undo
            </button>`
      }
    </div>`;
  }
}

/** The line's spoken part: Autoediting…, or the result while Undo is offered. */
function statusFrom(result: NoteAutoeditResult): string {
  if (result.isAutoediting) {
    return 'Autoediting…';
  }
  if (result.dropped !== undefined) {
    return describeAutoeditResult(result.dropped);
  }
  return '';
}

declare global {
  interface HTMLElementTagNameMap {
    'beuve-note-autoedit-line': BeuveNoteAutoeditLine;
  }
}
