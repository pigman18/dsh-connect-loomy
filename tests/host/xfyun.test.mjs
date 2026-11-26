/**
 * The app-config resolver behind the SMS login flow.
 *
 * The bug this file pins down: `loomyAppEnvCandidates` enumerated only the
 * macOS bundle paths (`/Applications/Loomy.app/...`), so on a Windows install
 * (`%ProgramFiles%\Loomy\resources\.env.prod`) every "send code" answered
 * 「没有找到可用的 Loomy 应用配置」 and adding an account was impossible. Three
 * properties are covered:
 *
 * 1. the candidate list follows the platform's real bundle layout;
 * 2. `LOOMY_APP_ENV_FILE` replaces (not merely precedes) the defaults;
 * 3. a failed probe is not cached, so installing the app is enough — the card's
 *   「重新检测」 promise holds without a DSH restart.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import {
  LOOMY_APP_ENV_FILE_ENV,
  loomyAppEnvCandidates,
  resetXfyunConfigCache,
  resolveXfyunConfig,
} from '../../lib/index.js'

const WIN_HOME = 'C:\\Users\\HP'

/** The plaintext (dev) spelling of the app's embedded account credentials. */
function envDocument(overrides = {}) {
  return [
    'VITE_XFYUN_BASE_URL=https://account.invalid',
    'VITE_XFYUN_ACCESS_KEY_ID=test-key-id',
    'VITE_XFYUN_ACCESS_KEY_SECRET=test-key-secret',
    'VITE_XFYUN_APP_ID=test-app',
    ...Object.entries(overrides).map(([key, value]) => `${key}=${value}`),
  ].join('\n')
}

test('windows candidates follow the bundled-app layout, not macOS paths', () => {
  const env = {
    ProgramFiles: 'C:\\Program Files',
    LOCALAPPDATA: 'C:\\Users\\HP\\AppData\\Local',
  }
  // `join` is host-platform specific, so the expectations are built the same
  // way the module builds them; only the platform *branch* is simulated here.
  const paths = loomyAppEnvCandidates('win32', env, WIN_HOME)

  assert.ok(paths.includes(join('C:\\Program Files', 'Loomy', 'resources', '.env.prod')))
  assert.ok(
    paths.includes(join('C:\\Users\\HP\\AppData\\Local', 'Programs', 'Loomy', 'resources', '.env.prod')),
    'a per-user install must be probed too',
  )
  assert.ok(paths.every((path) => !path.includes('Loomy.app')), 'macOS paths must not leak into win32')
  assert.equal(new Set(paths).size, paths.length, 'candidates are de-duplicated')
})

test('the machine-wide installer wins over the per-user one', () => {
  const env = { ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\HP\\AppData\\Local' }
  const paths = loomyAppEnvCandidates('win32', env, WIN_HOME)
  assert.ok(paths.indexOf(join('C:\\Program Files', 'Loomy', 'resources', '.env.prod')) === 0)
})

test('macOS still gets its Contents/Resources candidates', () => {
  const paths = loomyAppEnvCandidates('darwin', {}, '/Users/hp')
  assert.deepEqual(paths, [
    '/Applications/Loomy.app/Contents/Resources/.env.prod',
    join('/Users/hp', 'Applications', 'Loomy.app', 'Contents', 'Resources', '.env.prod'),
  ])
})

test('LOOMY_APP_ENV_FILE is an exclusive replacement', () => {
  const pinned = join(tmpdir(), 'pinned', '.env.prod')
  const paths = loomyAppEnvCandidates('win32', { [LOOMY_APP_ENV_FILE_ENV]: pinned }, WIN_HOME)
  assert.deepEqual(paths, [pinned])
})

test('resolveXfyunConfig decrypts the app config found under a platform root', (t) => {
  resetXfyunConfigCache()
  const root = mkdtempSync(join(tmpdir(), 'loomy-appenv-'))
  t.after(() => {
    resetXfyunConfigCache()
    rmSync(root, { recursive: true, force: true })
  })
  const file = join(root, 'Loomy', 'resources', '.env.prod')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, envDocument())

  const resolved = resolveXfyunConfig({ platform: 'win32', env: { ProgramFiles: root }, home: root })

  assert.equal(resolved.kind, 'ok')
  assert.equal(resolved.sourcePath, file)
  assert.equal(resolved.config.appId, 'test-app')
  assert.equal(resolved.config.baseURL, 'https://account.invalid')
})

test('a failed probe is not cached, so a later install needs no restart', (t) => {
  resetXfyunConfigCache()
  const root = mkdtempSync(join(tmpdir(), 'loomy-appenv-late-'))
  t.after(() => {
    resetXfyunConfigCache()
    rmSync(root, { recursive: true, force: true })
  })
  const file = join(root, 'Loomy', 'resources', '.env.prod')

  // First press: the app is not installed yet.
  const missing = resolveXfyunConfig({ platform: 'win32', env: { ProgramFiles: root }, home: root })
  assert.equal(missing.kind, 'missing')
  assert.match(missing.problem, /重新检测/u)
  assert.match(missing.problem, /LOOMY_APP_ENV_FILE/u)
  assert.match(missing.problem, new RegExp(file.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'))

  // Install it, then press send-code again: the same process must see it.
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, envDocument())
  const resolved = resolveXfyunConfig({ platform: 'win32', env: { ProgramFiles: root }, home: root })
  assert.equal(resolved.kind, 'ok', 'a missing result must not be cached forever')
  assert.equal(resolved.sourcePath, file)
})
