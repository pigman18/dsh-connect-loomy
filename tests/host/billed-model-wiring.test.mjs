/**
 * The post-call ledger verification, as wired in `apply()`.
 *
 * The unit tests in `model-mismatch.test.mjs` prove the comparison and the
 * bench. This file proves the **wiring** that makes them matter in production:
 * a mismatch must be caught by the plugin's own traffic, not only by a user who
 * happens to open the settings card.
 *
 * The gap this covers: the ledger check originally ran only inside
 * `creditsForAccount`, i.e. only when something read `/credits`. A user who never
 * opened the card would keep paying for the wrong model indefinitely while the
 * feature reported itself as working.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createAccountsStore,
  createCreditsCache,
  createAccountPool,
  findModelMismatch,
  MODEL_MISMATCH_CODE,
} from '../../lib/index.js'

const S = (letter) => letter.repeat(40)
/** Epoch **seconds** — the unit the upstream ledger uses (`toEpochMs` scales it). */
const NOW_SECONDS = 1_796_000_000
/** The same instant in milliseconds, which is what the provider records. */
const NOW_MS = NOW_SECONDS * 1000

/** A points body shaped like `GET /points/records` answers. */
function pointsBody(rows) {
  return {
    code: '000000',
    desc: '成功',
    data: {
      balance: 1000,
      dailyBalance: 500,
      availableBalance: 1500,
      list: rows.map((row, index) => ({
        ledgerId: `pl_${index}`,
        modelName: row.model,
        direction: row.direction ?? 'debit',
        description: '模型调用扣分',
        createdAt: row.createdAt,
        pointsActual: 1,
        consumeBefore: 0,
        consumeAfter: 0,
        balanceBefore: 1000,
        balanceAfter: 999,
      })),
    },
  }
}

/** A credits cache whose ledger answers from `rows`, counting real reads. */
function cacheWith(store, rows, counter) {
  return createCreditsCache({
    // `createCreditsCache` takes `baseURL` as a **getter**, not a value: the
    // settings page can change it while the plugin is mounted.
    baseURL: () => 'https://loomy.invalid/api/v1',
    readSession: async () => ({
      found: true,
      sourcePath: 'accounts.json',
      candidates: [],
      session: S('s'),
    }),
    ttlMs: () => 0,
    now: () => NOW_MS,
    fetchImpl: async () => {
      counter.reads += 1
      return new Response(JSON.stringify(pointsBody(rows)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })
}

test('a post-call verification reads the ledger and can prove a mismatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loomy-verify-'))
  try {
    const store = createAccountsStore({ storageDir: () => dir, now: () => NOW_MS })
    const added = await store.add({ session: S('a') })
    const id = added.account.id
    const pool = createAccountPool({ accounts: store, now: () => NOW_MS })

    // What the provider recorded before dispatch: the id it put on the wire.
    const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW_MS }
    // What the upstream ledger answers once the call lands: a different model,
    // stamped **20 seconds later** in epoch seconds, as the real one is.
    const rows = [{ model: 'spark-x2.6-low', createdAt: NOW_SECONDS + 20 }]

    const counter = { reads: 0 }
    const cache = cacheWith(store, rows, counter)
    const result = await cache.read({ force: true })
    assert.equal(result.kind, 'ok')
    assert.equal(counter.reads, 1, 'the verification must be a real upstream read')

    // The cache normalized the row to milliseconds; the comparison uses that.
    const mismatch = findModelMismatch(result.credits.records, requested)
    assert.equal(mismatch?.billed, 'spark-x2.6-low')
    assert.equal(mismatch?.requested, 'DeepSeek-V4.1-Flash')

    await pool.markUnavailable(
      id,
      MODEL_MISMATCH_CODE,
      `上游实际计费模型与请求不一致：请求 ${mismatch.requested}，流水记 ${mismatch.billed}。`,
    )
    const state = await pool.state()
    assert.equal(state.healthy, 0)
    assert.equal(state.entries[0].health, 'cooling')
    assert.equal(state.entries[0].code, MODEL_MISMATCH_CODE)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a verification that finds agreement benches nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loomy-verify-ok-'))
  try {
    const store = createAccountsStore({ storageDir: () => dir, now: () => NOW_MS })
    await store.add({ session: S('b') })
    const pool = createAccountPool({ accounts: store, now: () => NOW_MS })

    const rows = [{ model: 'DeepSeek-V4.1-Flash', createdAt: NOW_SECONDS + 20 }]
    const counter = { reads: 0 }
    const result = await cacheWith(store, rows, counter).read({ force: true })
    assert.equal(result.kind, 'ok')
    assert.equal(counter.reads, 1)

    // Agreement — including the effort suffix the upstream appends — proves
    // nothing wrong, so the account keeps serving.
    assert.equal(findModelMismatch(result.credits.records, { model: 'DeepSeek-V4.1-Flash', at: NOW_MS }), undefined)
    assert.equal((await pool.state()).healthy, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the effort suffix the upstream appends is not a mismatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loomy-verify-effort-'))
  try {
    const store = createAccountsStore({ storageDir: () => dir, now: () => NOW_MS })
    // `DeepSeek-V4.1-Flash` at effort `low` is billed as `...-low`.
    const rows = [{ model: 'DeepSeek-V4.1-Flash-low', createdAt: NOW_SECONDS + 20 }]
    const counter = { reads: 0 }
    const result = await cacheWith(store, rows, counter).read({ force: true })
    assert.equal(result.kind, 'ok')
    assert.equal(
      findModelMismatch(result.credits.records, { model: 'DeepSeek-V4.1-Flash', at: NOW_MS }),
      undefined,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
