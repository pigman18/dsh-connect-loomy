/**
 * dsh-connect-loomy — host entry.
 *
 * Wires the five host capabilities into one cordis plugin:
 *
 * 1. **credential discovery** (`src/auth.ts`) — read-only access to the Loomy
 *    desktop client's `auth-session.json`, never persisted;
 * 2. **catalog** (`src/catalog.ts`) — `/models` whitelist, normalised and
 *    cached under `$DSH_HOME`, plus the user's saved selection;
 * 3. **provider** (`src/provider.ts`) — one pi-ai route named `loomy`,
 *    registered through `ctx.llm.registerAdapter`, with per-request tracing
 *    headers and a session precheck before dispatch;
 * 4. **card routes** (`src/routes.ts`) — read-only status/diagnostics/credits
 *    plus the two CSRF-protected writes;
 * 5. **CLI** (`src/bin.ts`, separate entry) — `status`/`doctor`.
 *
 * The provider route is deliberately independent of the settings card: the
 * model selector works as soon as the plugin is mounted and signed in, even if
 * the browser half never loads.
 *
 * @module dsh-connect-loomy
 */

import { randomBytes } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { LlmError, resolveImageAttachmentAccess, type AdapterRegistrationHandle } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { createAuthStore } from './auth.js'
import type { AuthSnapshot } from './auth.js'
import { createCatalogStore } from './catalog.js'
import { createCreditsCache, type CreditsCache } from './credits.js'
import { createProviderRuntime } from './provider.js'
import { registerLoomyRoutes } from './routes.js'
import { stateFilePath } from './shared/paths.js'
import { createAuthDiscovery } from './shared/discover.js'
import { authSessionCandidatesWithPlugin, defaultPluginStorageDir } from './plugin-auth.js'
import { createLoginService } from './login.js'
import { createAccountPool, findModelMismatch, MODEL_MISMATCH_CODE, NO_POINTS_CODE, POOL_ROUTE, type RequestedModel } from './pool.js'
import { accountIdOf, createAccountsStore, type AccountRoute } from './accounts.js'
import { displayPhone, displayUserId } from './shared/text.js'
import { createSessionPrecheck } from './auth.js'
import { createStateStore } from './shared/state.js'
import { PROVIDER_ID } from './shared/types.js'
import { Config, live, settingsNamespaceOf, type Config as LoomyConfig } from './config.js'

/** Plugin name used by the cordis loader and diagnostics. */
export const name = 'connect-loomy'

/**
 * Hard service gate: without the LLM registry there is nothing to register a
 * provider into. `settings` and `webServer` are optional carriers and are
 * injected lazily by this module / the route module.
 */
export const inject = ['llm']

// Re-exported for the loader (`Config` is read as `plugin.Config`).
export { Config }
export type { LoomyConfig }

/** Test-facing re-exports: the host API is otherwise reachable only through a live DSH. */
export {
  accountViewOf,
  createAuthStore,
  credentialViewOf,
  nextStepsFor,
  readAuthSession,
  sessionFingerprint,
} from './auth.js'
export {
  KNOWN_EFFORTS,
  catalogUrls,
  createCatalogStore,
  extractModelList,
  mergeSelection,
  normalizeCatalog,
  normalizeCatalogModel,
  resolveEnabledIds,
} from './catalog.js'
export {
  clampPageSize,
  createCreditsCache,
  fetchCredits,
  fetchIdentity,
  normalizeLedgerRow,
  parseCreditsPayload,
} from './credits.js'
export {
  LOOMY_API,
  LOOMY_COMPAT,
  createProviderRuntime,
  displayNameFor,
  prepareLoomyHeaders,
  thinkingLevelMapFor,
  toPiModel,
} from './provider.js'
export { buildDiagnostics, buildStatus, registerLoomyRoutes } from './routes.js'
export {
  asNumber,
  asPositiveInt,
  asString,
  asStringArray,
  formatDateTime,
  isRecord,
  maskPhone,
  maskUserId,
  notSignedInMessage,
  parseMultiplier,
  redactSensitive,
  safeErrorMessage,
  toEpochMs,
} from './shared/text.js'
export { buildTracingHeaders, isTraceparent } from './shared/trace.js'
export { checkLoopback, hostMatchesListener, originIsLocal } from './shared/loopback.js'
export { createStateStore, emptyState, parseState, serializeState, STATE_VERSION } from './shared/state.js'
export {
  authSessionCandidates,
  discoveryRoots,
  resolveDshHome,
  stateFilePath,
  windowsAppData,
  windowsLocalAppData,
} from './shared/paths.js'
export {
  COMMUNITY,
  communityChannels,
  communityHref,
  isPlaceholder,
  ISSUES_URL,
  REPOSITORY_URL,
  type CommunityChannel,
} from './shared/community.js'
export {
  AUTH_FILE_NAME,
  createAuthDiscovery,
  DEFAULT_DISCOVERY_TTL_MS,
  discoverAuthSessionFiles,
  type AuthDiscovery,
  type DiscoveryOptions,
} from './shared/discover.js'
export { PROVIDER_ID, ROUTE_PREFIX, ROUTES } from './shared/types.js'
export { requestPlatform } from './shared/upstream.js'
export {
  configFromEnv,
  decryptLoomyEnv,
  loomyAppEnvCandidates,
  LOOMY_APP_ENV_FILE_ENV,
  resolveXfyunConfig,
  resetXfyunConfigCache,
  sendSmsCode,
  verifySmsCode,
  xfyunHeaders,
  xfyunStringToSign,
  PHONE_PATTERN,
} from './shared/xfyun.js'
export {
  accountIdOf,
  accountsFilePath,
  accountsView,
  createAccountsStore,
  parseAccounts,
  parseBundle,
  parseMismatchOf,
  routeDisplayName,
  routeForSlot,
  slotForRoute,
  isOurRoute,
} from './accounts.js'
export {
  authSessionCandidatesWithPlugin,
  clearPluginAuthSession,
  defaultPluginStorageDir,
  pluginAuthPath,
  readPluginAuthSession,
  writePluginAuthSession,
} from './plugin-auth.js'
export { createLoginService, SEND_CODE_COOLDOWN_MS, SMS_EXPIRES_MS } from './login.js'
export {
  createAccountPool,
  disqualifiesAccount,
  findModelMismatch,
  modelIdentityOf,
  DEFAULT_POOL_COOLDOWN_MS,
  MODEL_MISMATCH_CODE,
  POOL_ROUTE,
  NO_POINTS_CODE,
  type AccountPool,
  type ModelMismatch,
  type PoolEntryView,
  type PoolHealth,
  type RequestedModel,
} from './pool.js'

/**
 * Mount the plugin.
 *
 * `apply` stays synchronous: every network read happens lazily on a route, a
 * model call or a CLI invocation. The only immediate work is wiring and one
 * disk read for the cached catalog.
 */
export function apply(ctx: Context, config: LoomyConfig): void {
  const settingsNs = settingsNamespaceOf(ctx)

  // The settings page must not render a second, auto-generated form beside our
  // custom card (contract doc §1.3).
  ctx.inject(['settings'], (child) => {
    ctx.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'dsh-connect-loomy: settings section')
  })

  const baseURL = (): string => live(config.baseURL)
  const loomyVersion = (): string => live(config.loomyVersion)
  const state = createStateStore(stateFilePath())
  // Credential precedence (decision: plugin-first): `LOOMY_AUTH_SESSION_FILE`
  // when pinned (exclusive, unchanged) → the plugin's own login written by the
  // settings card → the desktop client's file. `auth.invalidate()` after a
  // login/logout is what makes the switch immediate.
  const pluginStorageDir = defaultPluginStorageDir()
  const authCandidates = authSessionCandidatesWithPlugin(pluginStorageDir)
  // `LOOMY_AUTH_SESSION_FILE` is an exclusive replacement: the fallback scan is
  // wired only when that pin is absent, so a pinned run can never reach a real
  // desktop credential through the scan.
  const authPinned = authCandidates.length === 1 && authCandidates[0]?.origin === 'env'
  const auth = createAuthStore({
    candidates: authCandidates,
    ttlMs: () => live(config.sessionTtlMs),
    // Windows ships the client under several `userData` names, so a fixed
    // candidate list is not enough there; the bounded fallback search only runs
    // while signed out and is dropped by `auth.invalidate()` on 「重新检测」.
    ...(authPinned ? {} : { discover: createAuthDiscovery() }),
  })
  const accounts = createAccountsStore({
    storageDir: () => pluginStorageDir,
    ttlMs: () => live(config.sessionTtlMs),
    readDesktop: async () => {
      const snapshot = await auth.read()
      return snapshot.found
        ? {
            found: true,
            ...(snapshot.session === undefined ? {} : { session: snapshot.session }),
            ...(snapshot.phone === undefined ? {} : { phone: snapshot.phone }),
            ...(snapshot.userId === undefined ? {} : { userId: snapshot.userId }),
          }
        : { found: false }
    },
  })
  /**
   * The session a given route must authenticate as.
   *
 */
  /**
   * The rotation pool. It shares the accounts store, so a failure mark written
   * by one call is what the next call's candidate filter reads.
   */
  const pool = createAccountPool({ accounts })

  /**
   * The session the single `loomy` route must authenticate as.
   *
   * Accounts are plugin state, not provider routes. Two rules decide who pays:
   *
   * 1. **Rotation on** → a random account that is not benched.
   * 2. **Rotation off** → the selected account, unless it is benched, in which
   *    case a healthy one is used and the switch is reported; if none is
   *    healthy the call fails with every account's reason instead of quietly
   *    using an account the user was told is unusable.
   *
   * "Benched" covers dead sessions, upstream refusals, an account caught billing
   * a different model than requested (`MODEL_MISMATCH_CODE`), and an account with
   * no spendable points left (see `creditsForAccount`, which marks those).
   *
   * **Every account benched is a hard stop, not a fallback.** It throws
   * `INVALID_REQUEST` — the code the host and the OpenAI-compatible surfaces map
   * to HTTP 400 — instead of returning `found: false`, which the provider turned
   * into `MISSING_CREDENTIAL` ("sign in again") even when the real reason was
   * "every account is on cooldown". One of those the user can fix by waiting;
   * the other sends them to re-login for nothing.
   */
  const sessionForRoute = async (_route: string): Promise<AuthSnapshot> => {
    const stateNow = await state.load()
    const stored = await accounts.list({ force: false })
    if (stored.length === 0) return auth.read()

    // Ask the pool, so the cooldown lives in exactly one place.
    const usable = await pool.usable()

    const benchedSummary = (): string =>
      stored
        .map((account) => {
          const who = account.label ?? account.phone ?? `slot ${account.slot}`
          const why = account.unavailableMessage ?? account.unavailableCode ?? '不可用'
          return `${who}：${why}`
        })
        .join('；')

    const allBenched = (): never => {
      throw new LlmError(
        `所有账号当前都不可用，已停止调用，避免继续用坏账号失败。原因——${benchedSummary()}。`
          + '可稍后重试（冷却到期会自动恢复），或到设置卡片里重新登录相应账号。',
        'INVALID_REQUEST',
      )
    }

    const rotate = stateNow.poolEnabled !== false && stored.length > 1
    let chosen: (typeof stored)[number] | undefined
    if (rotate) {
      if (usable.length === 0) return allBenched()
      const pick = await pool.pick()
      if (pick.kind === 'empty') return auth.read()
      if (pick.kind === 'none-healthy') return allBenched()
      chosen = pick.account
    } else {
      const selected = stored.find((account) => account.id === stateNow.activeAccountId)
      chosen =
        selected !== undefined && usable.includes(selected)
          ? selected
          : (usable[0] ?? undefined)
      // No healthy account to fall back to: the selected one is out and nothing
      // else can serve, so answer with the reason rather than the desktop file.
      if (chosen === undefined) return allBenched()
    }

    if (chosen === undefined) return auth.read()
    return {
      found: true,
      sourcePath: `accounts.json#slot-${chosen.slot}`,
      candidates: [],
      sourceAccountId: chosen.id,
      session: chosen.session,
      fingerprint: accountIdOf(chosen.session),
      ...(chosen.phone === undefined ? {} : { phone: chosen.phone }),
      ...(chosen.userId === undefined ? {} : { userId: chosen.userId }),
      loginAt: chosen.addedAt,
      sourceOrigin: 'plugin' as const,
    }
  }

  const catalog = createCatalogStore({
    baseURL,
    readSession: () => auth.read(),
    state,
    ttlMs: () => live(config.catalogTtlMs),
    timeoutMs: 20_000,
    logger: ctx.logger,
    onChanged: () => {
      // `getModels()` is read live on every request, so a catalog/selection
      // change only needs to tell selectors to re-list their models.
      ctx.emit('llm/models-updated', PROVIDER_ID)
    },
  })
  /**
   * Credits are per-account: each route gets its own cache so account 2's
   * balance never renders under account 1's name. Caches are created lazily
   * and dropped when a route disappears.
   */
  const creditsByRoute = new Map<string, CreditsCache>()
  const creditsFor = (route: string): CreditsCache => {
    let cache = creditsByRoute.get(route)
    if (cache === undefined) {
      cache = createCreditsCache({
        baseURL,
        readSession: () => sessionForRoute(route),
        pageSize: () => live(config.creditsPageSize),
        ttlMs: () => live(config.creditsTtlMs),
      })
      creditsByRoute.set(route, cache)
    }
    return cache
  }
  /**
   * Per-account credits, keyed by stored account id. Each cache reads that
   * account's own session, so the breakdown can never attribute one account's
   * balance to another.
   */
  const creditsByAccountId = new Map<string, ReturnType<typeof createCreditsCache>>()
  /**
   * The model each account was last asked to run.
   *
   * In memory only, and deliberately so: it exists to correlate one outbound
   * request with the ledger row it later produces. The ledger lags the request
   * by tens of seconds, so a persisted value would survive a restart and match
   * against unrelated rows. Losing it on restart costs one unverified call.
   */
  const requestedModels = new Map<string, RequestedModel>()
  /** Accounts with a check in flight, so concurrent calls cannot double-schedule. */
  const checksInFlight = new Set<string>()
  /**
   * How long after a call to look for its ledger row.
   *
   * The row lags the request by tens of seconds (measured 5–35 s on 2026-12-01),
   * and reading too early finds nothing — which is indistinguishable from
   * "everything agrees", so the check would silently never fire.
   */
  const LEDGER_CHECK_DELAY_MS = 45_000
  /**
   * Set below, once `creditsForAccount` exists.
   *
   * A separate binding rather than a forward reference inside the scheduler: a
   * `const` referenced from a closure that runs later *works*, but only until
   * someone calls the scheduler before that line executes — at which point it
   * throws a TDZ error from inside a background timer, where nobody would see
   * it. Assigning after the definition makes the order explicit.
   */
  let verifyAccountLedger: (accountId: string) => Promise<void> = async () => undefined
  /**
   * Remember what this account was asked to run, so the ledger can be checked.
   *
   * Also schedules the check, because the card-driven one only runs when
   * something reads `/credits`: a user who never opens the settings card would
   * otherwise keep paying for the wrong model forever.
   */
  const noteRequestedModel = (accountId: string, model: string, at: number): void => {
    requestedModels.set(accountId, { model, at })
    if (checksInFlight.has(accountId)) return
    checksInFlight.add(accountId)
    const timer = setTimeout(() => {
      checksInFlight.delete(accountId)
      void verifyAccountLedger(accountId)
    }, LEDGER_CHECK_DELAY_MS)
    // Never hold the process open for a background verification.
    timer.unref?.()
  }
  const creditsForAccount = (account: { id: string; session: string }): ReturnType<typeof createCreditsCache> => {
    let cache = creditsByAccountId.get(account.id)
    if (cache === undefined) {
      const inner = createCreditsCache({
        baseURL,
        readSession: async () => ({
          found: true,
          sourcePath: `accounts.json#${account.id}`,
          candidates: [],
          session: account.session,
        }),
        pageSize: () => live(config.creditsPageSize),
        ttlMs: () => live(config.creditsTtlMs),
      })
      cache = {
        read: async (readOptions) => {
          const result = await inner.read(readOptions)
          if (result.kind !== 'ok') return result
          // An account with nothing left to spend is unusable in exactly the way
          // a dead session is: the next call would fail. Reading the balance is
          // the only moment we learn that, so mark it here (and only here — a
          // zero balance is not an error, it is a fact about the account).
          if (result.credits.availableBalance <= 0) {
            await accounts
              .markUnavailable(account.id, NO_POINTS_CODE, '积分不足（可用余额为 0），暂不参与轮换')
              .catch(() => undefined)
            return result
          }
          // Same idea for the billed model: the ledger is the only place the
          // upstream admits which model it actually ran, and it is right here in
          // the response we just fetched. Checking it costs nothing extra.
          await checkBilledModel(account.id, result.credits.records)
          return result
        },
      }
      creditsByAccountId.set(account.id, cache)
    }
    return cache
  }

  /**
   * Bench an account whose ledger proves the upstream billed another model.
   *
   * This is the whole feature: `docs/loomy-upstream.md` §0.3 documents that an
   * unknown or renamed id silently falls back to the default model, and a live
   * run on 2026-12-01 showed a **known** id doing the same — every request left
   * as `DeepSeek-V4.1-Flash` and every ledger row said `spark-x2.6-low`. The
   * plugin cannot make the upstream honour the id, so it does the one thing it
   * can: stop spending that account and say why.
   *
   * Only one mark per proven mismatch. The card re-reads credits every minute;
   * re-marking would push `unavailableAt` forward on each refresh and the
   * cooldown would never lapse — the account would be benched by the pass that
   * was supposed to be checking on it.
   */
  const checkBilledModel = async (
    accountId: string,
    records: ReadonlyArray<{ direction: string; createdAt: number; model?: string }>,
  ): Promise<void> => {
    const requested = requestedModels.get(accountId)
    if (requested === undefined) return
    const mismatch = findModelMismatch(records, requested)
    if (mismatch === undefined) return
    // One verdict per request: drop it first so a second read of the same
    // ledger cannot re-apply the mark.
    requestedModels.delete(accountId)
    const current = (await accounts.list({ force: false })).find((entry) => entry.id === accountId)
    if (
      current !== undefined &&
      current.unavailableCode === MODEL_MISMATCH_CODE &&
      current.unavailableMessage?.includes(mismatch.billed) === true
    ) {
      return
    }
    await accounts
      .markUnavailable(
        accountId,
        MODEL_MISMATCH_CODE,
        `上游实际计费模型与请求不一致：请求 ${mismatch.requested}，流水记 ${mismatch.billed}。`
          + '已暂停该账号的轮换，冷却到期后会自动重试。',
      )
      .catch(() => undefined)
  }

  /**
   * One post-call verification: read this account's ledger and run the check.
   *
   * Assigned only now, after `creditsForAccount` exists — see `verifyAccountLedger`
   * for why the order is explicit rather than a forward reference.
   */
  verifyAccountLedger = async (accountId: string): Promise<void> => {
    try {
      const stored = await accounts.list({ force: true })
      const entry = stored.find((candidate) => candidate.id === accountId)
      if (entry === undefined) return
      // `force` so this is a real upstream read, not an answer cached before the
      // call landed. `creditsForAccount.read` is what runs `checkBilledModel`.
      await creditsForAccount(entry).read({ force: true })
    } catch {
      // A verification that fails must never affect the conversation that
      // scheduled it: the next call simply checks again.
    }
  }

  /** Slot-1 cache — what `/credits` reports when the card names no route. */
  const credits = createCreditsCache({
    baseURL,
    readSession: () => auth.read(),
    pageSize: () => live(config.creditsPageSize),
    ttlMs: () => live(config.creditsTtlMs),
  })
  const precheck = createSessionPrecheck({
    baseURL,
    ttlMs: () => live(config.precheckTtlMs),
    logger: ctx.logger,
  })
  const login = createLoginService({
    storageDir: () => pluginStorageDir,
    invalidateAuth: () => {
      auth.invalidate()
      accounts.invalidate()
    },
    accounts,
    refreshRoutes: async () => {
      await refreshRoutes()
    },
    logger: ctx.logger,
  })
  const runtime = createProviderRuntime({
    catalog,
    baseURL,
    loomyVersion,
    readSession: () => auth.read(),
    sessionForRoute,
    pool,
    noteRequestedModel,
    precheck,
    logger: ctx.logger,
    // Image input is served through the host's durable attachment service.
    // `dsh-attachment-local` is mounted by every shipped profile, but the read
    // stays lazy and optional: a profile without it must still boot, and only
    // an actual image request reports the missing capability.
    resolveAttachments: () => ctx.get('attachments'),
    resolveImageAccess: (attachments, ref) =>
      resolveImageAttachmentAccess(
        attachments,
        (hostPath) => ctx.get('fs')?.processPathFromHostPath(hostPath),
        ref,
      ),
  })

  const isEnabled = (): boolean => live(config.enabled) === true
  let registration: AdapterRegistrationHandle | undefined
  /** Signature of the route set currently installed, to skip no-op refreshes. */
  let routeSignature = ''

  const routeSignatureOf = (routes: readonly { route: string; displayName: string }[]): string =>
    routes.map((entry) => `${entry.route}\u0000${entry.displayName}`).join('\u0001')

  /**
   * Re-read the accounts and reconcile the provider routes.
   *
   * Called on mount, after every login/logout/account edit, and whenever a
   * request discovers the set changed — never on the request path itself, so
   * an inference call never waits for a disk read just to learn its route list.
   */
  const refreshRoutes = async (): Promise<readonly AccountRoute[]> => {
    // Default on: the feature must be visible, not hidden behind a switch the
    // user has to discover. Turning it off is the deliberate act now.
    const poolEnabled = (await state.load()).poolEnabled !== false
    const candidates = await accounts.routes({ force: true })
    // The pool route is a preference, not a fact about the accounts: register
    // it only when the user asked for automatic rotation.
    const routes = candidates.filter((entry) => entry.route !== POOL_ROUTE || poolEnabled)
    const next = routeSignatureOf(routes)
    if (next === routeSignature) return runtime.routes()
    routeSignature = next
    try {
      const installed = runtime.setRoutes(routes)
      if (isEnabled()) {
        const ids = installed.map((entry) => entry.route)
        if (ids.length === 0) {
          if (registration !== undefined) {
            registration()
            registration = undefined
          }
        } else if (registration === undefined) {
          registration = ctx.llm.registerAdapter(ids, runtime.adapter)
        } else {
          registration.replace(ids)
        }
        // Selectors must re-list: both the provider set and each provider's
        // display name changed.
        ctx.emit('llm/models-updated', ids[0] ?? PROVIDER_ID)
      }
    } catch (error) {
      ctx.logger.error('dsh-connect-loomy: could not reconcile the Loomy provider routes')
      ctx.logger.error(error)
    }
    return runtime.routes()
  }

  /**
   * Synchronous initial install.
   *
   * The provider runtime already carries the single base route (`loomy`), so
   * mounting registers exactly what the pre-multi-account build registered —
   * the model picker works the instant the plugin loads, with no window where
   * the plugin owns no route. `refreshRoutes()` then reconciles the real
   * account list over the top.
   */
  ctx.effect(() => {
    try {
      if (isEnabled()) {
        registration = ctx.llm.registerAdapter(
          runtime.routes().map((entry) => entry.route),
          runtime.adapter,
        )
      }
    } catch (error) {
      ctx.logger.error('dsh-connect-loomy: could not register the Loomy provider route')
      ctx.logger.error(error)
    }
    return () => {
      registration?.()
      registration = undefined
    }
  }, 'dsh-connect-loomy: provider route')

  void refreshRoutes().catch((error: unknown) => {
    ctx.logger.warn('dsh-connect-loomy: initial route reconciliation failed', error)
  })
  let lastBaseURL = baseURL()
  ctx.on('loader/volatile-update', () => {
    auth.invalidate()
    accounts.invalidate()
    void refreshRoutes()
    const nextBaseURL = baseURL()
    if (nextBaseURL !== lastBaseURL) {
      lastBaseURL = nextBaseURL
      // A different gateway invalidates the cached catalog; re-read it rather
      // than serving another region's multipliers for up to the cache TTL.
      void catalog.refresh()
    }
  })

  // Warm the disk cache so the first `/status` can answer immediately. This is
  // a local read; it never contacts the upstream.
  void catalog.hydrate().catch((error: unknown) => {
    ctx.logger.warn('dsh-connect-loomy: could not hydrate the cached catalog', error)
  })

  // Cold start: a fresh DSH_HOME has no cached catalog, so the model selector
  // would stay empty until the settings card happened to be opened. Once the
  // desktop client is visibly signed in, warm the catalog in the background.
  // This is deliberately fire-and-forget: mounting must never wait for (or
  // fail because of) the network, and the `.catch` keeps a warm-up rejection
  // from surfacing as an unhandled rejection in the host process. A failure is
  // silent here; routes and inference retry through their normal paths.
  void auth
    .read()
    .then((snapshot) => (snapshot.found ? catalog.ensure({ allowNetwork: true }) : undefined))
    .catch((error: unknown) => {
      ctx.logger.warn('dsh-connect-loomy: cold-start catalog warm-up failed', error)
    })

  registerLoomyRoutes(ctx, {
    auth,
    catalog,
    credits,
    creditsFor,
    creditsForAccount,
    accounts,
    onAccountRemoved: async (id: string) => {
      creditsByAccountId.delete(id)
      const current = await state.load()
      if (current.activeAccountId !== id) return
      const rest = await accounts.list({ force: true })
      const next = rest[0]?.id
      // Repoint explicitly rather than leaving a dangling id: the fallback would
      // pick an account anyway, but silently.
      await state.save(next === undefined ? { ...current, activeAccountId: undefined } : { ...current, activeAccountId: next })
    },
    activeAccount: {
      read: async () => (await state.load()).activeAccountId,
      write: async (id: string) => {
        const current = await state.load()
        await state.save({ ...current, activeAccountId: id })
      },
    },
    poolPreference: {
      read: async () => (await state.load()).poolEnabled !== false,
      write: async (enabled: boolean) => {
        const current = await state.load()
        await state.save({ ...current, poolEnabled: enabled })
      },
    },
    routes: () => runtime.routes(),
    refreshRoutes: async () => {
      await refreshRoutes()
    },
    login,
    csrfToken: randomBytes(24).toString('base64url'),
    baseURL,
    logger: ctx.logger,
  })

  ctx.logger.info(
    `dsh-connect-loomy: mounted (enabled=${String(isEnabled())}, baseURL=${baseURL()}, settingsNs=${settingsNs}, state=${state.path})`,
  )
}
