// Whole-app UI check (needs the backend :5000 and frontend :3000 running).
//  * every screen, in light and dark, desktop and phone width: loads, no page errors, no sideways scroll
//  * data cache, section tabs, role create / edit / delete pages, settings, theme, sidebar
// Creates one temporary role (e2e-platform-*) and removes it. Sends no email.
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const BACKEND = fileURLToPath(new URL('../../backend/', import.meta.url))
const { default: dotenv } = await import(pathToFileURL(BACKEND + 'node_modules/dotenv/lib/main.js').href)
dotenv.config({ path: BACKEND + '.env', quiet: true })

const WEB = 'http://localhost:3000'
const RUN = `e2e-platform-${Date.now().toString(36)}`
const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url))
fs.mkdirSync(SHOTS, { recursive: true })

let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log(`PASS  ${name}`) }
  else { failed += 1; console.log(`FAIL  ${name}  -> ${detail}`) }
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'light' })
const page = await context.newPage()
const problems = []
const gets = []
page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`))
// 401 before login is expected (the app asks who is signed in)
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && problems.push(`${page.url()}: ${m.text().slice(0, 200)}`))
page.on('request', (r) => r.url().includes(':5000/api/') && r.method() === 'GET' && gets.push(r.url().split('/api')[1]))

const settle = async () => {
  await page.waitForLoadState('networkidle')
  await page.getByText('Loading…').first().waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(600)
}
const open = async (path) => { await page.goto(WEB + path); await settle() }
const appears = (locator) => locator.first().waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false)
// how far the page content is wider than the screen (tables may scroll inside their own box)
const overflow = () => page.evaluate(() => {
  const main = document.querySelector('main') || document.documentElement
  return Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - window.innerWidth)
})
const nav = async (name) => { await page.locator('nav').getByRole('link', { name, exact: true }).click(); await settle() }

try {
  await open('/login')
  await page.locator('input[type="email"]').fill(process.env.ADMIN_EMAIL)
  await page.locator('input[type="password"]').fill(process.env.ADMIN_DEFAULT_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 })
  await settle()

  // first record of each kind, for the detail screens
  const firstHref = async (list, pattern) => {
    await open(list)
    const links = await page.locator('main a').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
    return links.find((h) => pattern.test(h || ''))
  }
  const job = await firstHref('/export/bookings', /^\/export\/bookings\/[0-9a-f]{24}$/)
  const quote = await firstHref('/export/quotations', /^\/export\/quotations\/[0-9a-f]{24}$/)
  const role = await firstHref('/team/roles', /^\/team\/roles\/[0-9a-f]{24}$/)

  const routes = ['/', '/export/quotations', '/export/quotations/new', quote, '/export/bookings', '/export/bookings/new', job,
    '/stock', '/stock/add', '/stock/import', '/export/clients/new', '/master-data', '/team', '/team/roles', '/team/roles/new', role, '/audit-logs', '/settings'].filter(Boolean)

  for (const [theme, width] of [['light', 1360], ['dark', 1360], ['light', 390], ['dark', 390]]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate((t) => localStorage.setItem('nvocc-theme', t), theme)
    for (const route of routes) {
      const before = problems.length
      await open(route)
      const wide = await overflow()
      const applied = await page.evaluate(() => document.documentElement.dataset.theme)
      const name = route.replace(/[0-9a-f]{24}/, ':id')
      const ok = wide <= 1 && applied === theme && problems.length === before && (await page.locator('main').innerText()).trim().length > 0
      check(`${theme} ${width}px ${name}`, ok, `overflow=${wide}px theme=${applied} ${problems.slice(before).join(' | ')}`)
      if (!ok) await page.screenshot({ path: `${SHOTS}${theme}-${width}${name.replace(/[/:]/g, '_')}.png`, fullPage: true })
    }
  }

  await page.setViewportSize({ width: 390, height: 800 })
  await open('/')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('link', { name: 'Settings' }).click()
  check('phone menu navigates and then closes', (await appears(page.getByRole('heading', { name: 'Settings' }))) && (await page.getByRole('link', { name: 'Audit Log' }).filter({ visible: true }).count()) === 0, 'menu stayed open')
  await page.setViewportSize({ width: 1360, height: 900 })

  // ─── cache ───
  await open('/')
  for (const tab of ['Quotations', 'Stock', 'Master Data', 'Roles']) await nav(tab)
  gets.length = 0
  for (const tab of ['Dashboard', 'Quotations', 'Stock', 'Master Data', 'Roles']) await nav(tab)
  check('reopening screens sends no requests', gets.length === 0, gets.join(' '))
  await page.getByRole('button', { name: 'Refresh data' }).click(); await settle()
  check('Refresh loads again from the server', gets.length > 0)

  // records and the other screens are reused too
  await nav('Quotations')
  const row = page.locator('main a[href*="/export/quotations/"]').filter({ hasNotText: 'New' }).first()
  if (await row.count()) {
    const href = await row.getAttribute('href')
    const openRecord = async () => { await page.locator(`main a[href="${href}"]`).first().click(); await settle() }
    await openRecord(); await nav('Quotations'); await nav('Audit Log'); await nav('Settings'); await nav('Quotations')
    gets.length = 0
    await openRecord(); await nav('Audit Log'); await nav('Settings')
    check('reopening a record, the audit log and settings sends no requests', gets.length === 0, gets.join(' '))
  }

  // a save drops only what it can change
  await nav('Stock'); await nav('Roles'); await nav('Master Data')
  await page.getByRole('tab', { name: 'Packages' }).click()
  await page.getByRole('button', { name: 'New Package' }).click()
  await page.getByTestId('form-panel').locator('input').fill(RUN)
  await page.getByTestId('form-panel').getByRole('button', { name: 'Save', exact: true }).click()
  const added = page.locator('main tbody tr').filter({ hasText: RUN })
  check('a new record shows at once', await appears(added))
  gets.length = 0
  await nav('Roles')
  check('a master data save leaves the roles list cached', gets.length === 0, gets.join(' '))
  await nav('Stock')
  check('...and reloads the stock screen', gets.some((u) => u.startsWith('/master/containers')), gets.join(' '))
  await nav('Master Data')
  await page.getByRole('tab', { name: 'Packages' }).click()
  await added.locator('button[title="Delete"]').click()
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
  check('a deleted record disappears at once', await added.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false))

  // ─── theme ───
  await page.evaluate(() => localStorage.setItem('nvocc-theme', 'light'))
  await open('/')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.reload(); await settle()
  check('theme choice survives a reload', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')

  // ─── tabs ───
  await open('/master-data')
  await page.getByRole('tab', { name: 'Units' }).click()
  check('master data tab is selected and marked', (await page.getByRole('tab', { name: 'Units' }).getAttribute('aria-selected')) === 'true')
  await open('/team')
  await page.getByRole('tab').nth(1).click()
  check('team tabs switch', (await page.getByRole('tab').nth(1).getAttribute('aria-selected')) === 'true')

  // ─── forms are on the page, not in pop-ups ───
  const popups = () => page.locator('div.fixed.inset-0').count()
  const panel = page.getByTestId('form-panel')
  await open('/master-data')
  await page.getByRole('button', { name: 'New Container Type' }).click()
  const above = await page.evaluate(() => {
    const form = document.querySelector('[data-testid="form-panel"]')
    const table = document.querySelector('main table')
    return !!form && (!table || !!(form.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING))
  })
  check('master data: the add form opens above the table, with no pop-up', above && (await popups()) === 0)
  await page.getByRole('button', { name: 'Hide form' }).click()
  check('master data: Hide form closes it', (await panel.count()) === 0)

  await open('/team')
  await page.getByRole('button', { name: 'Invite teammate' }).click()
  check('team: the invite form opens on the page', (await appears(panel)) && (await popups()) === 0)
  const roleButton = page.getByRole('button', { name: /^Role of / }).first()
  const rowHeight = (await page.locator('main tbody tr').first().boundingBox()).height
  await roleButton.click()
  const menuBox = await page.locator('[data-select-menu]').boundingBox()
  const viewport = page.viewportSize()
  check('team: the role menu is fully visible and does not stretch the row', menuBox.x >= 0 && menuBox.y >= 0 && menuBox.x + menuBox.width <= viewport.width && menuBox.y + menuBox.height <= viewport.height && (await page.locator('main tbody tr').first().boundingBox()).height === rowHeight && (await page.locator('[data-select-menu]').getByRole('option').count()) >= 3, JSON.stringify(menuBox))
  await page.keyboard.press('Escape')
  check('Escape closes a dropdown', (await page.locator('[data-select-menu]').count()) === 0)

  await open('/stock')
  await page.getByRole('link', { name: 'Add Stock' }).click()
  check('stock: Add Stock is its own page', (await appears(panel)) && page.url().endsWith('/stock/add') && (await popups()) === 0, page.url())
  await open('/stock')
  await page.getByRole('link', { name: 'Import Excel' }).click()
  check('stock: Import is its own page', (await appears(panel)) && page.url().endsWith('/stock/import') && (await popups()) === 0, page.url())
  await open('/stock')
  const view = page.getByRole('link', { name: /^View containers/ }).first()
  if (await view.count()) {
    await view.click(); await settle()
    check('stock: viewing containers is its own page', /\/stock\/containers\//.test(page.url()) && (await appears(page.locator('main tbody tr'))) && (await popups()) === 0, page.url())
  } else console.log('      (no stock in this database — containers page not opened)')

  // ─── role pages ───
  await open('/team/roles')
  await page.getByRole('link', { name: 'New role' }).click(); await settle()
  await page.getByLabel('Name', { exact: true }).fill(RUN)
  await page.getByLabel('All Booking permissions').check()
  await page.getByRole('button', { name: 'Save role' }).click()
  await page.waitForURL(/\/team\/roles$/); await settle()
  const card = page.locator('div.grid > div').filter({ hasText: RUN })
  check('new role is listed at once', await appears(card))
  await card.getByTitle('Edit').click(); await settle()
  check('edit page is prefilled', (await page.getByLabel('Name', { exact: true }).inputValue()) === RUN && (await appears(page.getByText('4 permissions selected'))))
  await page.getByLabel('Description').fill('edited')
  await page.getByRole('button', { name: 'Save role' }).click()
  await page.waitForURL(/\/team\/roles$/); await settle()
  check('edit is saved', await appears(card.getByText('edited')))
  await card.getByTitle('Delete').click()
  await page.getByRole('button', { name: 'Delete role' }).click()
  check('role is deleted', await card.waitFor({ state: 'detached', timeout: 20000 }).then(() => true).catch(() => false))

  // ─── settings ───
  await open('/settings')
  check('settings shows profile, password and email', (await appears(page.getByRole('heading', { name: 'Profile' }))) && (await appears(page.getByRole('heading', { name: 'Password' }))) && (await appears(page.getByTestId('smtp-status'))))
  await page.getByLabel('Current password').fill('wrong-password-1')
  await page.getByLabel('New password', { exact: true }).fill('another-pass-123')
  await page.getByLabel('Confirm new password').fill('another-pass-123')
  await page.getByRole('button', { name: 'Change password' }).click()
  check('a wrong current password shows an error and stays signed in', (await appears(page.getByText('Current password is incorrect'))) && page.url().endsWith('/settings'), page.url())
  problems.splice(0, problems.length, ...problems.filter((p) => !p.includes('400')))

  await open('/')
  check('removed Preview screen is not in the menu', (await page.locator('nav').getByText('Preview').count()) === 0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Sign out' }).last().click()
  await page.waitForURL(/\/login/, { timeout: 20000 })
  check('sign out returns to login', page.url().includes('/login'))
  check('no page errors during the run', problems.length === 0, problems.slice(0, 5).join(' | '))
} catch (err) {
  check('run completed without an unexpected error', false, err.message)
  await page.screenshot({ path: `${SHOTS}FAILURE.png`, fullPage: true }).catch(() => {})
} finally {
  await browser.close()
  console.log(`\n${passed}/${passed + failed} passed, run=${RUN}`)
  process.exit(failed ? 1 : 0)
}
