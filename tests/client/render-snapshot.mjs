/**
 * Render the SHIPPED card, from the SHIPPED bundle, with real route payloads —
 * then dump it to a file so the result can be looked at as an image.
 *
 * This exists because a hand-written HTML mock is not evidence: it proves what
 * the author intended, not what the plugin renders. The first restyle was
 * "verified" that way and came out half-applied in the browser.
 */
import { writeFileSync } from 'node:fs'
import { installFetch, mountPlugin, renderCard, setupDom } from './helpers.mjs'

const ACCOUNTS = {
  ok: true,
  primaryRoute: 'loomy',
  routes: [{ route: 'loomy', displayName: 'Loomy', origin: 'plugin', slot: 1 }],
  accounts: [
    {
      id: 'a1', slot: 1, route: 'loomy', displayName: '136****4458', origin: 'plugin',
      phone: '136****4458', label: '136****4458', health: 'available',
    },
    {
      id: 'a2', slot: 2, route: 'loomy-2', displayName: '134****0134', origin: 'plugin',
      phone: '134****0134', health: 'cooling', unavailable: true,
      unavailableAt: Date.now() - 60_000, unavailableCode: 'model_mismatch',
      unavailableMessage: '上游实际计费模型与请求不一致：请求 DeepSeek-V4.1-Flash，流水记 spark-x2.6-low。',
      recoversAt: Date.now() + 9 * 60_000,
      modelMismatch: { requested: 'DeepSeek-V4.1-Flash', billed: 'spark-x2.6-low' },
    },
    {
      id: 'a3', slot: 3, route: 'loomy-3', displayName: '135****2335', origin: 'plugin',
      phone: '135****2335', health: 'cooling', unavailable: true,
      unavailableAt: Date.now() - 30_000, unavailableCode: 'model_mismatch',
      unavailableMessage: '上游实际计费模型与请求不一致：请求 deepseek-v4-flash-1017，流水记 spark-x2.6-low。',
      recoversAt: Date.now() + 9.5 * 60_000,
      modelMismatch: { requested: 'deepseek-v4-flash-1017', billed: 'spark-x2.6-low' },
    },
    {
      id: 'a4', slot: 4, route: 'loomy-4', displayName: '132****5164', origin: 'plugin',
      phone: '132****5164', health: 'unusable', unavailable: true,
      unavailableAt: Date.now() - 120_000, unavailableCode: 'MISSING_CREDENTIAL',
      unavailableMessage: '登录态已失效，需要重新登录后才会回到轮换。',
    },
  ],
}

const CREDITS = {
  ok: true,
  balance: 54506, dailyBalance: 20000, availableBalance: 74506, fetchedAt: Date.now(),
  records: [],
  perAccount: [
    { accountId: 'a1', route: 'loomy', account: '136****4458', balance: 4861, dailyBalance: 5000, availableBalance: 9861 },
    { accountId: 'a2', route: 'loomy-2', account: '134****0134', balance: 16160, dailyBalance: 5000, availableBalance: 21160 },
    { accountId: 'a3', route: 'loomy-3', account: '135****2335', balance: 16258, dailyBalance: 5000, availableBalance: 21258 },
    { accountId: 'a4', route: 'loomy-4', account: '132****5164', balance: 16205, dailyBalance: 5000, availableBalance: 21205 },
  ],
}

const STATUS = {
  ok: true, csrfToken: 'csrf-test', enabledModelIds: ['DeepSeek-V4.1-Flash'],
  catalog: { total: 6, enabled: 1, refreshedAt: Date.now() },
  account: { phone: '136****4458', userId: '2611**********8681', route: 'loomy' },
  credential: { sourceOrigin: 'plugin', sourcePath: 'accounts.json#slot-1' },
}

const POOL = { ok: true, enabled: true, accountCount: 4, healthyCount: 1, active: true }

await setupDom()
const { entry, t } = mountPlugin('zh')
installFetch({
  '/plugins/dsh-connect-loomy/status': { body: STATUS },
  '/plugins/dsh-connect-loomy/credits': { body: CREDITS },
  '/plugins/dsh-connect-loomy/accounts': { body: ACCOUNTS },
  '/plugins/dsh-connect-loomy/pool': { body: POOL },
  '/plugins/dsh-connect-loomy/auth/state': { body: { ok: true, pluginLoggedIn: true, effectiveSource: 'plugin' } },
  '/plugins/dsh-connect-loomy/accounts/active': { body: { ok: true, rotating: true } },
})

const html = await renderCard(entry, t, async ({ container }) => {
  // Let the card's mount effects land their payloads.
  await new Promise((resolve) => setTimeout(resolve, 400))
  const styles = Array.from(document.querySelectorAll('style[data-plugin]'))
    .map((node) => node.textContent)
    .join('\n')
  // The CSS goes in a real `<style>` element; only the markup is in the body.
  // Concatenating the sheet beside the markup rendered it as visible text.
  const page = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>${styles}</style>
<style>body{background:#f6f7f9;margin:0;padding:16px;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}.container{max-width:560px}</style>
</head><body><div class="container">${container.innerHTML}</div></body></html>`
  return page
})

writeFileSync(new URL('./rendered-card.html', import.meta.url), html, 'utf8')
console.log('wrote rendered-card.html', html.length, 'bytes')
console.log('account rows rendered:', (html.match(/loomy-acct-row/g) ?? []).length)
console.log('rail present:', html.includes('loomy-acct-rail'))
console.log('chip present:', html.includes('loomy-acct-chip'))
