/**
 * The account pool: pick a usable account per call, at random, and remember
 * which ones refused so the next call skips them.
 *
 * Why opt-in (a separate `loomy-pool` route rather than the default):
 * routing a call to an account the user did not pick makes billing
 * unpredictable, so the pool is an explicit choice. The per-account routes stay
 * exactly as before, and a conversation that binds to `loomy-2` still spends
 * account 2 every time.
 *
 * Selection rules:
 * - candidates are the stored accounts that are **not** in cooldown;
 * - the choice is uniform random among them (not round-robin: concurrent calls
 *   must not all land on the same account just because it was "next");
 * - when every account is in cooldown, the least-recently-failed one is tried
 *   again instead of failing the request outright — a pool with no candidates
 *   is worse than a risky retry, and the failure is re-recorded if it recurs.
 *
 * Cooldown marks persist in `accounts.json` (`unavailableAt`/`Code`/`Message`)
 * so they survive a restart and the settings card can say *why* an account is
 * being skipped.
 *
 * @module dsh-connect-loomy/pool
 */

import type { AccountsStore, StoredAccount } from './accounts.js'

/** Route id of the pool. Kept out of `loomy-N` so slot maths never sees it. */
export const POOL_ROUTE = 'loomy-pool'

/** Failure code used when an account has no spendable points left. */
export const NO_POINTS_CODE = 'no_points'

/**
 * Failure code used when the points ledger proves the upstream billed a
 * **different model** than the one this call asked for.
 *
 * This is not a transient fault of the account, but it is not the caller's
 * mistake either: the request left with the right `model` id and the upstream
 * silently answered something else (see `docs/loomy-upstream.md` §0.3 — an
 * unknown id falls back to the default model). Waiting is what makes it
 * recoverable, so it takes the ordinary cooldown rather than a permanent ban:
 * treating it as permanent would discard an account that may start honouring
 * the id again, and billing it is exactly what the user asked us to stop.
 */
export const MODEL_MISMATCH_CODE = 'model_mismatch'

/** How long an account stays out of rotation after a failure. */
export const DEFAULT_POOL_COOLDOWN_MS = 10 * 60 * 1000

/**
 * How the upstream spells a reasoning effort onto a billed model name.
 *
 * The ledger appends the effort to the model id it actually ran
 * (`spark-x2.6-low` for `spark-x2.6` at the default `low`), so a raw string
 * comparison would report a mismatch on every single call. Effort is a property
 * of the request, not of the model's identity, and therefore not part of it.
 */
const EFFORT_SUFFIX = /-(?:none|minimal|low|medium|high|xhigh|max)$/u

/**
 * The identity part of a model id, for comparing "what I asked for" against
 * "what the ledger says was billed".
 *
 * Case and spacing are ignored as well: the upstream echoes `DeepSeek-V4.1-Flash`
 * in responses but writes `deepseek-v4-flash` style names in other places, and a
 * mismatch report that is really a case difference would bench every account.
 */
export function modelIdentityOf(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(EFFORT_SUFFIX, '')
}

/** What one account was last asked to run, and when. */
export interface RequestedModel {
  /** The `model` id this plugin put on the wire. */
  model: string
  /** Epoch ms the request was dispatched; ledger rows before it are unrelated. */
  at: number
}

/** One proven mismatch: the model asked for, the model the ledger billed. */
export interface ModelMismatch {
  requested: string
  billed: string
  /** Epoch ms of the ledger row that proved it. */
  at: number
}

/**
 * Decide whether a points ledger proves the upstream billed another model.
 *
 * Only **debit** rows that name a model and landed **after** the request count:
 * a row from before it belongs to an earlier call, and a row without `model`
 * (`modelName` is an empty string on non-model ledger entries) says nothing.
 * The newest qualifying row wins — it is the one that corresponds to the most
 * recent call.
 *
 * Returns `undefined` both when everything agrees and when there is simply not
 * enough evidence yet. The ledger lags the request by tens of seconds, so "no
 * row yet" is the normal answer right after a call, not a failure.
 */
export function findModelMismatch(
  records: ReadonlyArray<{ direction: string; createdAt: number; model?: string }>,
  requested: RequestedModel,
): ModelMismatch | undefined {
  const expected = modelIdentityOf(requested.model)
  let newest: { model: string; at: number } | undefined
  for (const record of records) {
    if (record.direction !== 'debit') continue
    const model = record.model
    if (model === undefined || model.length === 0) continue
    if (record.createdAt < requested.at) continue
    if (newest === undefined || record.createdAt > newest.at) {
      newest = { model, at: record.createdAt }
    }
  }
  if (newest === undefined) return undefined
  if (modelIdentityOf(newest.model) === expected) return undefined
  return { requested: requested.model, billed: newest.model, at: newest.at }
}

/** One selection: the account, or why nothing could be chosen. */
export type PoolPick =
  | { kind: 'ok'; account: StoredAccount; healthy: number; total: number }
  | { kind: 'empty'; reason: string }
  /**
   * Every account is benched. Field names the full set so the caller can say
   * *why* each one is out instead of only "nothing available".
   *
   * `account` used to be populated ("the least-recently-failed one") and every
   * caller ignored it, which meant the request went ahead on a benched account —
   * the opposite of what a bench is for. It is gone on purpose: a caller that
   * wants a risky retry has to ask for one explicitly.
   */
  | {
      kind: 'none-healthy'
      healthy: 0
      total: number
      /** One entry per benched account, in store order. */
      benched: PoolEntryView[]
    }

export interface AccountPool {
  /** Choose an account for one call. Never throws. */
  pick(): Promise<PoolPick>
  /** Record that a call through `id` failed in a disqualifying way. */
  markUnavailable(id: string, code: string, message: string): Promise<void>
  /** Record that a call through `id` succeeded. */
  markHealthy(id: string): Promise<void>
  /** Accounts not currently benched, in store order. */
  usable(): Promise<StoredAccount[]>
  /** Pool state for the settings card. */
  state(): Promise<{ total: number; healthy: number; entries: PoolEntryView[] }>
}

/** Lifecycle of one account: usable, or benched until `recoversAt`. */
export type PoolHealth = 'available' | 'cooling' | 'unusable'

/** One account's pool status, session-free. */
export interface PoolEntryView {
  id: string
  slot: number
  route: string
  unavailable: boolean
  unavailableAt?: number
  code?: string
  message?: string
  /**
   * `cooling` — the bench expires and the account returns on its own;
   * `unusable` — waiting cannot fix it (dead session), so the user must act.
   */
  health: PoolHealth
  /**
   * When the account becomes a candidate again, in epoch ms. Absent for a
   * healthy account and for one that only the user can repair.
   */
  recoversAt?: number
}

/** Failure classes that disqualify an account for the cooldown window. */
const DISQUALIFYING =
  /MISSING[_\s]?CREDENTIAL|UNSUPPORTED[_\s]?CONTENT|100002|100004|余额不足|积分不足|quota|rate[\s_-]?limit/iu

/**
 * Codes whose bench no timer should be promised for.
 *
 * This decides **what the card may claim about recovery**, not whether the
 * account is usable: every bench still lapses when its cooldown does, because
 * only re-trying tells us whether the session was really dead (the user may have
 * signed in again in the meantime, and the plugin has no way to be notified).
 * Saying "recovers at 14:05" for a rejected token would be a promise the plugin
 * cannot keep, so the card words those rows as "sign in again" instead.
 */
const NO_PROMISED_RECOVERY = new Set(['MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', NO_POINTS_CODE])

/** Does this failure mean "skip that account next time"? */
export function disqualifiesAccount(text: string | undefined): boolean {
  return text !== undefined && DISQUALIFYING.test(text)
}

/** Create the pool over one accounts store. */
export function createAccountPool(options: {
  accounts: AccountsStore
  cooldownMs?: () => number
  now?: () => number
  /** Injectable for deterministic tests. */
  random?: () => number
}): AccountPool {
  const now = options.now ?? (() => Date.now())
  const random = options.random ?? Math.random
  const cooldownMs = (): number => {
    const value = options.cooldownMs?.()
    return typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? value
      : DEFAULT_POOL_COOLDOWN_MS
  }

  /**
   * When this account becomes a candidate again, or `undefined` when it is one
   * already.
   *
   * **The one definition of "when is it back".** `isHealthy`, `pick()` and the
   * card all derive from it, because two clocks drift apart the first time one
   * of them learns a rule the other does not have — and the drift shows up as a
   * card that says "recovers at 14:05" beside a ranking that keeps refusing the
   * account at 14:06. (A regression test caught exactly that divergence here.)
   *
   * Every bench lapses on its cooldown, including a dead session: the plugin is
   * never told when the user signs in again, so re-trying after the window is the
   * only way to find out, and refusing forever would discard an account that has
   * since been repaired.
   */
  const recoversAtOf = (account: StoredAccount): number | undefined => {
    if (account.unavailableAt === undefined) return undefined
    return account.unavailableAt + cooldownMs()
  }

  const isHealthy = (account: StoredAccount): boolean => {
    const recoversAt = recoversAtOf(account)
    return recoversAt === undefined || now() >= recoversAt
  }

  const viewOf = (account: StoredAccount): PoolEntryView => {
    const recoversAt = recoversAtOf(account)
    // Lapsed bench → healthy, whatever the code said. Check this first: an
    // expired `MISSING_CREDENTIAL` mark must not keep answering `unusable`.
    if (recoversAt === undefined || now() >= recoversAt) {
      return {
        id: account.id,
        slot: account.slot,
        route: account.slot === 1 ? 'loomy' : `loomy-${account.slot}`,
        unavailable: false,
        ...(account.unavailableAt === undefined ? {} : { unavailableAt: account.unavailableAt }),
        ...(account.unavailableCode === undefined ? {} : { code: account.unavailableCode }),
        ...(account.unavailableMessage === undefined ? {} : { message: account.unavailableMessage }),
        health: 'available',
      }
    }
    // A bench that lapses on a timer is `cooling`; one the card must not promise
    // a time for is `unusable` — still skipped, still expiring on the same clock,
    // but worded as "sign in again" instead of a countdown.
    const unpromisable =
      account.unavailableCode !== undefined && NO_PROMISED_RECOVERY.has(account.unavailableCode)
    const health: PoolHealth = unpromisable ? 'unusable' : 'cooling'
    return {
      id: account.id,
      slot: account.slot,
      route: account.slot === 1 ? 'loomy' : `loomy-${account.slot}`,
      unavailable: true,
      ...(account.unavailableAt === undefined ? {} : { unavailableAt: account.unavailableAt }),
      ...(account.unavailableCode === undefined ? {} : { code: account.unavailableCode }),
      ...(account.unavailableMessage === undefined ? {} : { message: account.unavailableMessage }),
      health,
      ...(health === 'cooling' ? { recoversAt } : {}),
    }
  }

  return {
    async pick() {
      const accounts = await options.accounts.list({ force: true })
      if (accounts.length === 0) {
        return { kind: 'empty', reason: 'endpoint 池里还没有账号，请先在账户页登录或导入。' }
      }
      const healthy = accounts.filter(isHealthy)
      if (healthy.length > 0) {
        const index = Math.min(healthy.length - 1, Math.floor(random() * healthy.length))
        return {
          kind: 'ok',
          account: healthy[index] as StoredAccount,
          healthy: healthy.length,
          total: accounts.length,
        }
      }
      // Every account is benched. Hand back the reasons and nothing else: the
      // caller used to bill the least-recently-failed one anyway, which is the
      // opposite of what a bench is for.
      return {
        kind: 'none-healthy',
        healthy: 0,
        total: accounts.length,
        benched: accounts.map(viewOf),
      }
    },

    async markUnavailable(id, code, message) {
      await options.accounts.markUnavailable(id, code, message)
    },

    async markHealthy(id) {
      await options.accounts.markHealthy(id)
    },

    async usable() {
      const accounts = await options.accounts.list({ force: false })
      return accounts.filter(isHealthy)
    },

    async state() {
      const accounts = await options.accounts.list({ force: true })
      const entries = accounts.map(viewOf)
      return {
        total: accounts.length,
        healthy: accounts.filter(isHealthy).length,
        entries,
      }
    },
  }
}
