/**
 * The one wiring that makes the billed-model check reachable at all.
 *
 * This file exists because the check *looked* installed and *never ran*: the
 * built bundle contained `findModelMismatch`, the account list rendered a
 * `health` field, and `accounts.json` had not been written once in two hours.
 *
 * The cause was an ordering bug no earlier test could see. `guardForPool(...)`
 * only *builds* a generator; its body runs on the first `next()`, and the
 * account id is written **inside that same `next()`** by `resolveApiKey`. The
 * record therefore read `context.accountId` before anything had set it, the
 * guard skipped, and `noteRequestedModel` was never called.
 *
 * So the assertion here is deliberately about the *callback firing during a real
 * dispatch*, not about the comparison (that is `model-mismatch.test.mjs`). A test
 * that calls the comparison directly would have passed the whole time.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAccountsStore, createProviderRuntime } from '../../lib/index.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const S = (letter) => letter.repeat(40)

const CATALOG_MODEL = {
  id: 'DeepSeek-V4.1-Flash',
  name: 'DeepSeek V4.1 Flash(x2.0)',
  multiplier: 2,
  contextWindow: 1048576,
  maxOutput: 384000,
  vision: false,
  efforts: ['none', 'low'],
  defaultEffort: 'low',
}

/** Mount a runtime over one stored account, and record every ledger note. */
async function mount(t) {
  const dir = mkdtempSync(join(tmpdir(), 'loomy-note-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const accounts = createAccountsStore({ storageDir: () => dir })
  const added = await accounts.add({ session: S('a'), phone: '13800000001' })

  const noted = []
  const runtime = createProviderRuntime({
    catalog: { enabledModels: () => [CATALOG_MODEL] },
    baseURL: () => 'https://loomy.invalid/api/v1',
    loomyVersion: () => '0.9.39',
    readSession: async () => ({
      found: true,
      sourcePath: 'x',
      candidates: [],
      session: S('a'),
    }),
    // Multi-account path: this is what makes `wrapCall` take the pool branch and
    // what gives `resolveApiKey` an account id to attribute the call to.
    sessionForRoute: async () => ({
      found: true,
      sourcePath: 'accounts.json#slot-1',
      candidates: [],
      sourceAccountId: added.account.id,
      session: S('a'),
    }),
    pool: {
      pick: async () => ({ kind: 'ok', account: added.account, healthy: 1, total: 1 }),
      markUnavailable: async () => undefined,
      markHealthy: async () => undefined,
      usable: async () => [added.account],
      state: async () => ({ total: 1, healthy: 1, entries: [] }),
    },
    noteRequestedModel: (accountId, model, at) => noted.push({ accountId, model, at }),
    precheck: async () => ({ ok: true, definite: false }),
  })
  return { runtime, added, noted }
}

/** One SSE answer: a text delta then a stop. */
function sseResponse(model) {
  const frame = (choices) => ({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 1,
    model,
    choices,
  })
  const frames = [
    frame([{ index: 0, delta: { content: 'hi' }, finish_reason: null }]),
    frame([{ index: 0, delta: {}, finish_reason: 'stop' }]),
  ]
  return new Response(
    `${frames.map((entry) => `data: ${JSON.stringify(entry)}\n\n`).join('')}data: [DONE]\n\n`,
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  )
}

test('a real dispatch records the requested model against the paying account', async (t) => {
  const { runtime, added, noted } = await mount(t)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => sseResponse(CATALOG_MODEL.id)
  try {
    for await (const _chunk of runtime.adapter.stream({
      provider: 'loomy',
      model: CATALOG_MODEL.id,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    })) {
      // drain
    }
  } finally {
    globalThis.fetch = originalFetch
  }

  // Before the fix this stayed empty: the record read `context.accountId` at a
  // moment when `resolveApiKey` had not written it yet.
  assert.equal(noted.length, 1, 'the ledger note must fire exactly once per dispatch')
  assert.equal(noted[0].accountId, added.account.id, 'attributed to the account that pays')
  assert.equal(noted[0].model, CATALOG_MODEL.id, 'the model id that went on the wire')
  assert.equal(typeof noted[0].at, 'number')
  assert.ok(noted[0].at > 0)
})

test('a dispatch that fails before auth still does not invent a note', async (t) => {
  const { runtime, noted } = await mount(t)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('must not be reached')
  }
  try {
    await assert.rejects(async () => {
      for await (const _chunk of runtime.adapter.stream({
        provider: 'loomy',
        // Not in the catalog: the adapter refuses locally, before any I/O.
        model: 'not-a-catalog-model',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      })) {
        // drain
      }
    })
  } finally {
    globalThis.fetch = originalFetch
  }
  // Nothing was billed, so nothing may be recorded — a note here would later be
  // matched against some other call's ledger row.
  assert.equal(noted.length, 0)
})
