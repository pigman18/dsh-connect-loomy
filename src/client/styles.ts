/**
 * Card styles, injected once into `<head>`.
 *
 * The family convention (workbuddy / web-search) is inline CSS in the client
 * bundle, deduplicated by a `data-plugin-css` tag id. Only `--dsw-*` design
 * tokens are used, with a neutral fallback so the card still reads correctly in
 * a host that has not loaded the token sheet yet.
 *
 * @module dsh-connect-loomy/client/styles
 */

/** Stable tag id; changing it re-injects the sheet after an upgrade. */
const STYLE_TAG_ID = 'dsh-connect-loomy/card.css'

/** Card CSS. Kept as a plain string so the bundle needs no CSS-module runtime. */
export const CARD_CSS = `
.loomy-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 13px;
  line-height: 1.55;
}
/* Header: text on the left, the community entry pinned to the top-right. */
.loomy-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  flex-wrap: wrap;
}
.loomy-header-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.loomy-community {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-left: auto;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  white-space: nowrap;
}
.loomy-community-title { font-weight: 600; }
.loomy-community-items { display: inline-flex; flex-wrap: wrap; gap: 4px 10px; }
.loomy-community-link { color: var(--dsw-alias-label-link, #2563eb); text-decoration: none; }
.loomy-community-link:hover { text-decoration: underline; }
@media (max-width: 520px) {
  /* Narrow card: the corner block drops under the subtitle instead of crushing it. */
  .loomy-community { white-space: normal; margin-left: 0; }
}
.loomy-title { font-size: 15px; font-weight: 600; }
.loomy-subtitle { color: var(--dsw-alias-label-tertiary, #6b7280); }
/* Composer account drawer: anchored above the badge, never widening the row. */
.loomy-pill-anchor { position: relative; display: inline-flex; }
.loomy-pill-open { background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.12)); }
.loomy-drawer {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 30;
  width: 260px;
  max-height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.16));
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  box-shadow: 0 8px 28px rgba(15, 23, 42, 0.28);
  text-align: left;
}
.loomy-drawer-head { display: flex; align-items: center; gap: 8px; }
.loomy-drawer-refresh {
  margin-left: auto;
  padding: 3px 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.18));
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  white-space: nowrap;
}
.loomy-drawer-refresh:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary, #1f2328);
}
.loomy-drawer-refresh:disabled { opacity: 0.55; cursor: default; }
.loomy-drawer-close {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.loomy-drawer-pool {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 2px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
  font-size: 12px;
}
.loomy-drawer-list { display: flex; flex-direction: column; gap: 2px; }
.loomy-drawer-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.loomy-drawer-row:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1)); }
.loomy-drawer-row:disabled { cursor: default; opacity: 0.65; }
.loomy-drawer-row-active {
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.14));
  font-weight: 600;
}
.loomy-drawer-identity { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.loomy-drawer-credits { flex: 0 0 auto; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary, #4b5563); }
.loomy-drawer-check { flex: 0 0 auto; color: var(--dsw-alias-state-success-primary, #15803d); }

/* Account list: one card per account (dot · identity · state · points · actions).
   Modelled on the family's pool card, where a row is a bordered card with a
   coloured left rail rather than a bare flex line: the state has to be readable
   at a glance from across the page, and a text badge alone is not. */
.loomy-acct-list { display: flex; flex-direction: column; gap: 4px; }
.loomy-acct-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px 6px 0;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, transparent);
  font-size: 12px;
  line-height: 1.5;
  overflow: hidden;
}
.loomy-acct-row:hover { background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.08)); }
/* A benched row keeps its card but loses emphasis: still listed, still yours,
   just not currently paying for calls. */
.loomy-acct-row.is-benched { background: var(--dsw-alias-bg-layer-1, transparent); }
.loomy-acct-row.is-cooling { border-color: var(--dsw-alias-border-l2, rgba(234, 179, 8, 0.45)); }
/* Left rail: the state colour, the width of the card. */
.loomy-acct-rail {
  flex: 0 0 3px;
  align-self: stretch;
  border-radius: 8px 0 0 8px;
  background: transparent;
}
.loomy-acct-row.is-cooling .loomy-acct-rail { background: var(--dsw-alias-accent-warning, #d97706); }
/* Status dot: ok is quiet, cooling is amber, unusable is red. */
.loomy-acct-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-top: 0;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary, #9ca3af);
}
.loomy-acct-dot.is-ok { background: var(--dsw-alias-accent-success, #16a34a); }
.loomy-acct-dot.is-cooling { background: var(--dsw-alias-accent-warning, #d97706); }
.loomy-acct-dot.is-unusable { background: var(--dsw-alias-accent-danger, #dc2626); }
.loomy-acct-main { display: flex; flex-direction: column; gap: 1px; flex: 1 1 auto; min-width: 0; }
.loomy-acct-line { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; min-width: 0; }
/* State chips: small, pill-shaped, colour-coded — the family's card uses the
   same "one chip per verdict" shape so the eye scans the column. */
.loomy-acct-chip {
  flex: 0 0 auto;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 16px;
  font-weight: 600;
  white-space: nowrap;
}
.loomy-acct-chip.is-cooling {
  color: var(--dsw-alias-accent-warning, #b45309);
  background: var(--dsw-alias-accent-warning-bg, rgba(217, 119, 6, 0.14));
}
.loomy-acct-chip.is-unusable {
  color: var(--dsw-alias-accent-danger, #b91c1c);
  background: var(--dsw-alias-accent-danger-bg, rgba(220, 38, 38, 0.12));
}
.loomy-acct-chip.is-mismatch {
  color: var(--dsw-alias-accent-danger, #b91c1c);
  background: var(--dsw-alias-accent-danger-bg, rgba(220, 38, 38, 0.12));
}
/* Second line: the reason, in the card's small grey voice.
   One truncated line, with the full sentence on hover: the family's card keeps
   its rows at a fixed height, and a reason that wraps to three lines pushes
   every other account off the screen for a fact the user needs once. */
.loomy-acct-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.loomy-acct-credits {
  flex: 0 0 auto;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary, #4b5563);
}
.loomy-credit-accounts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
}
/* The identity gets the free space and truncates only when truly cramped; the
   route badge and the action keep their natural width so a row stays a row. */
.loomy-acct-identity {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 40%;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Buttons in a row must not inherit a block-level width from the host panel. */
.loomy-acct-row .loomy-button { flex: 0 0 auto; width: auto; }
.loomy-row-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.loomy-add { display: flex; flex-direction: column; gap: 6px; }

/* Account rows (multi-account): one row per provider route. */
.loomy-accounts { display: flex; flex-direction: column; gap: 10px; }
.loomy-account-rows { display: flex; flex-direction: column; gap: 8px; }
.loomy-account-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.08));
}
.loomy-account-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
.loomy-account-identity { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.loomy-account-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; }
.loomy-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1, transparent);
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
}

/* SMS login form (account tab). Inputs mirror the host's settings fields. */
.loomy-login { display: flex; flex-direction: column; gap: 10px; }
.loomy-login-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.loomy-input {
  flex: 1 1 140px;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.14));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 13px;
}
.loomy-input:focus {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary, #2563eb);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 22%, transparent);
}
.loomy-input:disabled { opacity: 0.55; cursor: not-allowed; }
.loomy-add-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 10px;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.08));
}
/* Import box: full width, monospace, and a footer that keeps the button where
   the eye expects it (right) with the state text on the left. */
.loomy-textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  min-height: 84px;
  max-height: 220px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.14));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.5;
  resize: vertical;
}
.loomy-textarea:focus {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary, #2563eb);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 22%, transparent);
}
.loomy-add-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.loomy-add-foot .loomy-button { margin-left: auto; flex: 0 0 auto; }

/* Composer credit readout (conversation.input.right), sitting just before the
   model picker. Deliberately tiny and shrinkable: the model name must keep its
   room, so the badge gives way (ellipsis) rather than pushing it out. */
.loomy-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 132px;
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.loomy-pill:hover { background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.12)); }
.loomy-pill-busy { opacity: 0.6; cursor: progress; }
.loomy-tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  border-radius: 8px;
  align-self: flex-start;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.08));
}
.loomy-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font: inherit;
  padding: 4px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.loomy-tab:hover { color: var(--dsw-alias-label-primary, #1f2328); }
.loomy-tab[aria-selected="true"] {
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12);
}
.loomy-panel { display: flex; flex-direction: column; gap: 14px; }
.loomy-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, transparent);
}
.loomy-section-title { font-weight: 600; font-size: 13px; }
.loomy-muted { color: var(--dsw-alias-label-tertiary, #6b7280); }
.loomy-warning { color: var(--dsw-alias-label-primary-dimmed, #b45309); }
.loomy-error { color: var(--dsw-alias-state-error-primary, #b91c1c); }
.loomy-row {
  display: grid;
  grid-template-columns: minmax(96px, max-content) 1fr;
  gap: 4px 12px;
  align-items: baseline;
}
.loomy-label { color: var(--dsw-alias-label-tertiary, #6b7280); }
.loomy-value { min-width: 0; overflow-wrap: anywhere; }
.loomy-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.loomy-toolbar-spacer { flex: 1; }
.loomy-button {
  appearance: none;
  font: inherit;
  padding: 4px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.18));
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, #1f2328);
  cursor: pointer;
}
.loomy-button:hover:not(:disabled) { border-color: var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.3)); }
.loomy-button:focus-visible,
.loomy-tab:focus-visible,
.loomy-check:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #2563eb);
  outline-offset: 1px;
}
.loomy-button:disabled { opacity: 0.55; cursor: default; }
.loomy-button-primary {
  background: var(--dsw-alias-state-business-primary, #2563eb);
  border-color: var(--dsw-alias-state-business-primary, #2563eb);
  color: var(--dsw-alias-label-primary-inverted, #fff);
}
.loomy-button-ghost { background: transparent; }
.loomy-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.14));
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1));
  font-size: 12px;
  white-space: nowrap;
}
.loomy-badge-ok { color: var(--dsw-alias-state-success-primary, #15803d); }
.loomy-badge-danger { color: var(--dsw-alias-state-error-primary, #b91c1c); }
.loomy-models { display: flex; flex-direction: column; gap: 4px; }
.loomy-model {
  display: grid;
  grid-template-columns: 24px minmax(0, 1.5fr) max-content max-content max-content max-content minmax(120px, 1fr);
  gap: 8px;
  align-items: center;
  padding: 6px 8px;
  border-radius: 8px;
}
.loomy-model:hover { background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1)); }
.loomy-model-head {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
  border-radius: 0;
}
.loomy-model-name { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.loomy-model-name-text { font-weight: 500; overflow-wrap: anywhere; }
.loomy-model-id { font-size: 11px; color: var(--dsw-alias-label-tertiary, #6b7280); }
.loomy-check { width: 15px; height: 15px; accent-color: var(--dsw-alias-state-business-primary, #2563eb); }
.loomy-pre {
  margin: 0;
  padding: 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1));
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 320px;
  overflow: auto;
}
.loomy-steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
.loomy-notice {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.12));
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1));
}
.loomy-notice-error {
  border-color: var(--dsw-alias-state-error-primary, #b91c1c);
  color: var(--dsw-alias-state-error-primary, #b91c1c);
}
.loomy-credits { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
.loomy-credit-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.1));
}
.loomy-credit-value { font-size: 16px; font-weight: 600; }
.loomy-records { display: flex; flex-direction: column; gap: 2px; }
.loomy-record {
  /* Five columns of very different widths (time, what, which model, how much,
     which account): flex keeps each at its natural size and lets the
     description absorb the slack. */
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 4px 0;
  border-bottom: 1px dashed var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.1));
}
.loomy-record-time {
  flex: 0 0 auto;
  min-width: 8.6em;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.loomy-record-model {
  flex: 0 0 auto;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--dsw-alias-label-secondary, #4b5563);
  max-width: 14em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.loomy-record > .loomy-value { flex: 1 1 auto; min-width: 0; }
.loomy-record > .loomy-record-positive,
.loomy-record > .loomy-record-negative { flex: 0 0 auto; }
.loomy-record:last-child { border-bottom: 0; }
.loomy-record-positive { color: var(--dsw-alias-state-success-primary, #15803d); }
.loomy-record-negative { color: var(--dsw-alias-state-error-primary, #b91c1c); }
.loomy-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
`

/**
 * A short, stable-per-content stamp for this stylesheet.
 *
 * The tag id has to change when the CSS does. Keying it on the plugin name alone
 * made every restyle invisible in a browser that already had the old tag: the
 * dedupe below found `style[data-plugin-css="…"]`, returned, and the new rules
 * were never inserted — while the JSX, which React does replace, kept updating.
 * The symptom was a card that showed *some* of a change (the dot, the label) and
 * none of the rest (borders, rails, chips), which reads as "the plugin ignored
 * me" instead of "the stylesheet is stale".
 *
 * A 32-bit FNV-1a over the text is enough: this only distinguishes builds, and a
 * collision would merely reuse an older sheet with the same tag id — the exact
 * situation we are fixing, not a correctness problem.
 */
function styleStampOf(css: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < css.length; index += 1) {
    hash ^= css.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/**
 * Inject the stylesheet once per document, replacing a stale one.
 *
 * Safe to call during render: idempotent for a given CSS text, and a no-op
 * outside a DOM (SSR, tests without jsdom).
 */
export function ensureStyles(): void {
  if (typeof document === 'undefined') return
  const tagId = `${STYLE_TAG_ID}?v=${styleStampOf(CARD_CSS)}`
  // Anything this plugin previously injected is ours to remove, whatever stamp
  // it carried — otherwise a hot reload would stack a new sheet beside the old
  // one and the old rules (same selectors, later in the sheet) could still win.
  for (const stale of Array.from(document.querySelectorAll('style[data-plugin="dsh-connect-loomy"]'))) {
    if ((stale as HTMLStyleElement).dataset.pluginCss !== tagId) stale.remove()
  }
  if (document.querySelector(`style[data-plugin-css="${tagId}"]`) !== null) return
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-connect-loomy'
  tag.dataset.pluginCss = tagId
  tag.textContent = CARD_CSS
  document.head.appendChild(tag)
}
