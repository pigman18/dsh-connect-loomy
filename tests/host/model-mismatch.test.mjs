/**
 * The billed-model check.
 *
 * The bug this file pins down, measured on 2026-12-01 against the live upstream:
 * every request left as `DeepSeek-V4.1-Flash` (the response even echoed that id
 * back) while every points-ledger row said `spark-x2.6-low`, and the model
 * answered "科大讯飞，讯飞星火大模型" when asked who trained it. `provider_name` in
 * the same gateway's 400s was `iflytek-spark-loomy-2` for **five different
 * model ids** — the outer OpenAI-compatible layer echoes whatever `model` the
 * caller sent, the inner layer routes to one fixed backend.
 *
 * The plugin cannot make the upstream honour the id, so it does the two things
 * it can: bench the account that proves a mismatch (with a cooldown, so it
 * returns by itself) and refuse the call once nothing is left to try.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createAccountPool,
  createAccountsStore,
  findModelMismatch,
  modelIdentityOf,
  MODEL_MISMATCH_CODE,
  DEFAULT_POOL_COOLDOWN_MS,
  parseMismatchOf,
} from '../../lib/index.js'

const S = (letter) => letter.repeat(40)
const NOW = 1_000_000_000

/** One ledger row, shaped like `GET /points/records`'s `list`. */
const debit = (model, createdAt) => ({
  direction: 'debit',
  createdAt,
  model,
  pointsActual: 1,
  balanceAfter: 100,
})

const freshStore = () => {
  const dir = mkdtempSync(join(tmpdir(), 'loomy-mismatch-'))
  return {
    dir,
    store: createAccountsStore({ storageDir: () => dir, now: () => NOW }),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

test('the effort suffix is not part of a model identity', () => {
  // The ledger appends the effort the request ran at (`spark-x2.6-low`), so a
  // raw comparison would report a mismatch on every single call.
  assert.equal(modelIdentityOf('spark-x2.6-low'), 'spark-x2.6')
  assert.equal(modelIdentityOf('spark-x2.6-high'), 'spark-x2.6')
  assert.equal(modelIdentityOf('DeepSeek-V4.1-Flash'), 'deepseek-v4.1-flash')
  assert.equal(modelIdentityOf('deepseek-v4-flash-1017'), 'deepseek-v4-flash-1017')
  // A trailing word that is NOT an effort stays part of the id.
  assert.equal(modelIdentityOf('qwen3.8-flash'), 'qwen3.8-flash')
  assert.equal(modelIdentityOf('GLM-5.3-Flash'), 'glm-5.3-flash')
})

test('a matching ledger row is not a mismatch', () => {
  const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW }
  assert.equal(findModelMismatch([debit('DeepSeek-V4.1-Flash', NOW + 5000)], requested), undefined)
  // Same model, different effort spelling: still the same model.
  assert.equal(findModelMismatch([debit('deepseek-v4.1-flash-low', NOW + 5000)], requested), undefined)
})

test('a different billed model is a mismatch, and both ids are reported', () => {
  const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW }
  const found = findModelMismatch([debit('spark-x2.6-low', NOW + 30_000)], requested)
  assert.deepEqual(found, { requested: 'DeepSeek-V4.1-Flash', billed: 'spark-x2.6-low', at: NOW + 30_000 })
})

test('rows from before the request are not evidence', () => {
  // The call was the one that started at NOW; an earlier row belongs to an
  // earlier call and proving anything with it would bench a healthy account.
  const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW }
  assert.equal(findModelMismatch([debit('spark-x2.6-low', NOW - 1000)], requested), undefined)
})

test('credit rows and model-less rows say nothing about the billed model', () => {
  const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW }
  const credited = { direction: 'credit', createdAt: NOW + 1000, model: 'spark-x2.6-low', pointsActual: 5000, balanceAfter: 5000 }
  const noModel = { direction: 'debit', createdAt: NOW + 1000, pointsActual: 1, balanceAfter: 100 }
  assert.equal(findModelMismatch([credited], requested), undefined)
  assert.equal(findModelMismatch([noModel], requested), undefined)
})

test('the newest qualifying row wins', () => {
  const requested = { model: 'DeepSeek-V4.1-Flash', at: NOW }
  const found = findModelMismatch(
    [debit('spark-x2.6-low', NOW + 10_000), debit('GLM-5.3-Flash', NOW + 20_000)],
    requested,
  )
  assert.equal(found?.billed, 'GLM-5.3-Flash')
})

test('a mismatch benches the account and it comes back after the cooldown', async () => {
  const { store, cleanup } = freshStore()
  try {
    const added = await store.add({ session: S('a'), phone: '13800000001' })
    assert.equal(added.kind, 'ok')
    const id = added.account.id

    const pool = createAccountPool({ accounts: store, now: () => NOW })
    await pool.markUnavailable(id, MODEL_MISMATCH_CODE, '上游实际计费模型与请求不一致：请求 X，流水记 Y。')

    // Benched: the pool has nothing to offer and says why.
    const pick = await pool.pick()
    assert.equal(pick.kind, 'none-healthy')
    assert.equal(pick.benched[0].code, MODEL_MISMATCH_CODE)
    assert.equal(pick.benched[0].health, 'cooling')
    assert.equal(pick.benched[0].recoversAt, NOW + DEFAULT_POOL_COOLDOWN_MS)

    // A mismatch is not the user's fault and waiting does repair it, so it must
    // NOT be classified as needing the user (that would keep it out forever).
    const state = await pool.state()
    assert.equal(state.entries[0].health, 'cooling')
    assert.equal(state.healthy, 0)

    // Past the cooldown the same account is a candidate again, with no
    // user action at all.
    const later = createAccountPool({ accounts: store, now: () => NOW + DEFAULT_POOL_COOLDOWN_MS + 1 })
    const again = await later.pick()
    assert.equal(again.kind, 'ok')
    assert.equal(again.account.id, id)
  } finally {
    cleanup()
  }
})

test('a dead session is worded as unusable but still lapses on its cooldown', async () => {
  const { store, cleanup } = freshStore()
  try {
    const added = await store.add({ session: S('b') })
    const id = added.account.id
    const pool = createAccountPool({ accounts: store, now: () => NOW })
    await pool.markUnavailable(id, 'MISSING_CREDENTIAL', '登录态已失效')

    // The card must not promise a recovery time for a rejected token: the
    // plugin is never told when the user signs in again.
    const state = await pool.state()
    assert.equal(state.entries[0].health, 'unusable')
    assert.equal(state.entries[0].recoversAt, undefined)

    // But the bench still lapses — re-trying is the only way to learn that the
    // session was repaired, and refusing forever would discard the account.
    const muchLater = createAccountPool({ accounts: store, now: () => NOW + DEFAULT_POOL_COOLDOWN_MS + 1 })
    assert.equal((await muchLater.pick()).kind, 'ok')
    assert.equal((await muchLater.state()).entries[0].health, 'available')
  } finally {
    cleanup()
  }
})

test('a mismatch does NOT behave like a dead session', async () => {
  const { store, cleanup } = freshStore()
  try {
    const added = await store.add({ session: S('b2') })
    const pool = createAccountPool({ accounts: store, now: () => NOW })
    await pool.markUnavailable(added.account.id, MODEL_MISMATCH_CODE, 'mismatch')
    const state = await pool.state()
    // Waiting is exactly what repairs this one, so it gets a real countdown.
    assert.equal(state.entries[0].health, 'cooling')
    assert.equal(state.entries[0].recoversAt, NOW + DEFAULT_POOL_COOLDOWN_MS)
  } finally {
    cleanup()
  }
})

test('with every account benched the pool refuses instead of picking one', async () => {
  const { store, cleanup } = freshStore()
  try {
    const one = await store.add({ session: S('c') })
    const two = await store.add({ session: S('d') })
    const pool = createAccountPool({ accounts: store, now: () => NOW })
    await pool.markUnavailable(one.account.id, MODEL_MISMATCH_CODE, 'mismatch')
    await pool.markUnavailable(two.account.id, MODEL_MISMATCH_CODE, 'mismatch')

    const pick = await pool.pick()
    assert.equal(pick.kind, 'none-healthy')
    assert.equal(pick.healthy, 0)
    assert.equal(pick.total, 2)
    assert.equal(pick.benched.length, 2)
    // The old shape handed back an account here, which every caller billed.
    assert.equal('account' in pick, false)
  } finally {
    cleanup()
  }
})

test('one healthy account keeps the pool serving while another is benched', async () => {
  const { store, cleanup } = freshStore()
  try {
    const bad = await store.add({ session: S('e') })
    const good = await store.add({ session: S('f') })
    const pool = createAccountPool({ accounts: store, now: () => NOW })
    await pool.markUnavailable(bad.account.id, MODEL_MISMATCH_CODE, 'mismatch')

    const pick = await pool.pick()
    assert.equal(pick.kind, 'ok')
    assert.equal(pick.account.id, good.account.id)
    assert.equal(pick.healthy, 1)
    assert.equal(pick.total, 2)
  } finally {
    cleanup()
  }
})

test('the mismatch message is parsed back into both model ids', () => {
  // The exact sentence `src/index.ts` writes. It contains 请求 twice ("与请求
  // 不一致" and "请求 deepseek-…"), which an unanchored pattern captured as the
  // model name — the card rendered "不一致：请求 deepseek-v4-flash-1017".
  const message =
    '上游实际计费模型与请求不一致：请求 deepseek-v4-flash-1017，流水记 spark-x2.6-low。'
    + '已暂停该账号的轮换，冷却到期后会自动重试。'
  assert.deepEqual(parseMismatchOf(message), {
    requested: 'deepseek-v4-flash-1017',
    billed: 'spark-x2.6-low',
  })
  assert.deepEqual(parseMismatchOf(undefined), {})
  assert.deepEqual(parseMismatchOf('some other reason'), {})
})
