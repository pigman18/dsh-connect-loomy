/**
 * The stylesheet must replace a stale copy, not defer to it.
 *
 * The bug this pins down is the one the user reported as "you showed me a
 * prettier card than the app renders": the restyle was in the bundle, the JSX
 * (dot, label, spacing) updated because React replaces it, and the CSS did not —
 * so the card came out half-old. `ensureStyles` keyed its `<style>` tag on the
 * plugin name alone and returned early when it found one, which is always the
 * case in a browser that has loaded the card before.
 *
 * A test that only checked "the CSS text is in the bundle" would have passed the
 * whole time, which is exactly why the earlier verification missed it. These go
 * through a real card render instead: that is what calls `ensureStyles`.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installFetch, mountPlugin, renderCard, setupDom, defaultRoutes } from './helpers.mjs'

/** Every stylesheet this plugin owns, as currently attached. */
function pluginSheets() {
  return Array.from(document.querySelectorAll('style[data-plugin="dsh-connect-loomy"]'))
}

/** Mount the card once with every route stubbed, so a render is cheap. */
async function renderOnce() {
  const { entry, t } = mountPlugin('zh')
  installFetch(defaultRoutes())
  await renderCard(entry, t, async () => undefined)
}

test('a stale stylesheet from an earlier build is replaced', async () => {
  await setupDom()
  globalThis.document.head.innerHTML = ''

  // A browser that already rendered the card once: the old sheet is attached
  // under the old, content-independent tag id.
  const stale = globalThis.document.createElement('style')
  stale.dataset.plugin = 'dsh-connect-loomy'
  stale.dataset.pluginCss = 'dsh-connect-loomy/card.css'
  stale.textContent = '.loomy-acct-row { padding: 4px 6px; }'
  globalThis.document.head.appendChild(stale)

  await renderOnce()

  const sheets = pluginSheets()
  assert.equal(sheets.length, 1, 'the old sheet must not survive alongside the new one')
  assert.notEqual(sheets[0], stale, 'the stale element has to be the one removed')
  assert.equal(
    sheets[0].dataset.pluginCss.startsWith('dsh-connect-loomy/card.css?v='),
    true,
    'the tag id must carry a content stamp, or the next restyle is invisible again',
  )
  // The new rules really are in there — this is what the user could not see.
  assert.match(sheets[0].textContent, /loomy-acct-rail/u)
  assert.match(sheets[0].textContent, /loomy-acct-chip/u)
})

test('a second render does not stack a second sheet', async () => {
  await setupDom()
  globalThis.document.head.innerHTML = ''

  await renderOnce()
  const first = pluginSheets()
  assert.equal(first.length, 1)

  await renderOnce()
  const second = pluginSheets()
  assert.equal(second.length, 1, 'idempotent for the same CSS text')
  assert.equal(second[0], first[0], 'the same element is reused')
})

test('leftovers from earlier hot reloads are cleaned up, not duplicated', async () => {
  await setupDom()
  globalThis.document.head.innerHTML = ''

  for (const stamp of ['dsh-connect-loomy/card.css', 'dsh-connect-loomy/card.css?v=old']) {
    const tag = globalThis.document.createElement('style')
    tag.dataset.plugin = 'dsh-connect-loomy'
    tag.dataset.pluginCss = stamp
    tag.textContent = '.loomy-card { color: red; }'
    globalThis.document.head.appendChild(tag)
  }

  await renderOnce()

  const sheets = pluginSheets()
  assert.equal(
    sheets.length,
    1,
    'old copies would otherwise accumulate, and the last one wins on equal selectors',
  )
  assert.match(sheets[0].textContent, /loomy-acct-rail/u)
})

test("another plugin's stylesheet is left alone", async () => {
  await setupDom()
  globalThis.document.head.innerHTML = ''

  const foreign = globalThis.document.createElement('style')
  foreign.dataset.plugin = 'dsh-connect-workbuddy'
  foreign.dataset.pluginCss = 'workbuddy/card.css'
  foreign.textContent = '.dsm-workbuddy-pool { color: blue; }'
  globalThis.document.head.appendChild(foreign)

  await renderOnce()

  assert.equal(
    globalThis.document.querySelectorAll('style[data-plugin="dsh-connect-workbuddy"]').length,
    1,
  )
  assert.equal(pluginSheets().length, 1)
})
