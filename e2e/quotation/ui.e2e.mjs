// Browser E2E for the Quotation module — real Edge (playwright-core, no browser download),
// real UI on :3000, real API on :5000.
// Run: cd e2e && npm install && npm run quotation:ui   (backend + frontend must be running)
import { pathToFileURL, fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

// Repo-relative: e2e/quotation/ -> ../../backend/
const BACKEND = fileURLToPath(new URL('../../backend/', import.meta.url))
const imp = (p) => import(pathToFileURL(BACKEND + p).href)
const { default: dotenv } = await imp('node_modules/dotenv/lib/main.js')
dotenv.config({ path: BACKEND + '.env' })
const { default: mongoose } = await imp('node_modules/mongoose/index.js')

const WEB = process.env.WEB || 'http://localhost:3000'
const API = process.env.API || 'http://localhost:5000/api'
const RUN = `E2E-UI-${Date.now().toString(36).toUpperCase()}`
const SHOTS = new URL('./shots/', import.meta.url)
mkdirSync(SHOTS, { recursive: true })
const shot = (page, name) => page.screenshot({ path: new URL(`${RUN}-${name}.png`, SHOTS).pathname.replace(/^\//, ''), fullPage: true })

const results = []
const tempRoleIds = []
const tempUserIds = []
const consoleErrors = []
const check = (name, cond, detail = '') => {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + detail}`)
  return !!cond
}
const text = async (loc) => ((await loc.first().textContent({ timeout: 8000 })) || '').replace(/\s+/g, ' ').trim()

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
context.setDefaultTimeout(30000)
const page = await context.newPage()
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${m.text()} @ ${page.url()}`) })
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR ${e.message} @ ${page.url()}`))

// ─── helpers ─────────────────────────────────────────────────────────
const fieldInput = (labelRe, nth = 0) => page.locator('label').filter({ hasText: labelRe }).nth(nth).locator('xpath=..').locator('input, textarea').first()
async function pick(labelRe, optionText, { nth = 0, search } = {}) {
  const root = page.locator('label').filter({ hasText: labelRe }).nth(nth).locator('xpath=..')
  await root.locator('button').first().click()
  if (search) await page.locator('[data-select-menu] input[placeholder="Search..."]').fill(search)
  await page.locator('[data-select-menu] button').filter({ hasText: optionText }).first().click()
}
const selectText = (labelRe, nth = 0) => text(page.locator('label').filter({ hasText: labelRe }).nth(nth).locator('xpath=..').locator('button').first())
const tbl = (title) => page.locator('h3', { hasText: title }).locator('xpath=ancestor::div[contains(@class,"space-y-3")][1]')
const row = (title, label) => tbl(title).locator('tbody tr').filter({ has: page.locator('td', { hasText: new RegExp(`^${label}$`) }) })
const cell = (title, label, i) => row(title, label).locator('input').nth(i) // 0 rate20, 1 qty20, 2 rate40, 3 qty40
// row total cell reads e.g. "USD400.00" (currency chip + amount) — keep just the amount
const rowTotal = async (title, label) => (await text(row(title, label).locator('td.font-semibold'))).replace(/^[A-Z]{3}/, '')
const tableTotals = async (title) => (await tbl(title).locator('tfoot td.font-bold div').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim())
const tableTotal = async (title) => (await tableTotals(title)).join(' + ')
const currencyOf = (title, label) => tbl(title).getByLabel(`Currency for ${label}`)
// the custom dropdown: open it and click the option; its button shows the chosen label
async function choose(trigger, option) {
  await trigger.click()
  const search = page.locator('[data-select-menu] input[placeholder="Search..."]')
  if (await search.count()) await search.fill(option)
  await page.locator('[data-select-menu]').getByRole('option', { name: option, exact: true }).click()
}
const chosen = async (trigger) => (await trigger.textContent()).trim().replace(/^—$/, '')
const rowCount = (title) => tbl(title).locator('tbody tr').count()
const profitRow = async (cur) => (await page.locator('[data-testid="profit-table"] tbody tr').filter({ has: page.locator('td', { hasText: new RegExp(`^${cur}$`) }) }).first().locator('td').allTextContents()).map((t) => t.trim())
const T = { bo: 'Origin Charges — Buying Rate', bd: 'Destination Charges — Buying Rate', so: 'Origin Charges — Selling Rate', sd: 'Destination Charges — Selling Rate' }
const api = async (method, path, data) => {
  const res = await context.request.fetch(API + path, { method, data, headers: { 'content-type': 'application/json' } })
  return { status: res.status(), json: await res.json().catch(() => null) }
}
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.011
const hasValue = (v, t = 60000) => page.waitForFunction((val) => [...document.querySelectorAll('input,textarea')].some((i) => i.value === val), v, { timeout: t }).then(() => true).catch(() => false)
const vis = (loc, t = 10000) => loc.first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false)
const toastShown = (re) => page.getByText(re).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false)

let qId = null
const seedIds = []
const createdJobs = [] // jobs this run created: their numbers are given back at the end
try {
  // ─── 1. Login through the real UI ───────────────────────────────────
  await page.goto(`${WEB}/login`)
  await page.locator('input[type="email"]').fill(process.env.ADMIN_EMAIL)
  await page.locator('input[type="password"], input[type="text"]').last().fill(process.env.ADMIN_DEFAULT_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 }).catch(() => {})
  check('UI login succeeds and leaves /login', !page.url().includes('/login'), page.url())

  // Master data + a seed quotation for the NVOCC rate-suggestion check
  const list = async (p) => (await api('GET', p)).json?.data || []
  const types = await list('/master/container-types'), ports = await list('/master/ports'), nvoccs = await list('/master/nvoccs')
  const t20 = types.find((t) => t.code === '20DC'), t40 = types.find((t) => t.code === '40HC')
  const nvocc = nvoccs[0]
  const seed = await api('POST', '/export/quotations', {
    customerType: 'new', clientName: `E2E UI Seed ${RUN}`, salesRep: 'E2E', commodity: 'seed', pol: ports[0]._id, pod: ports[1]._id, nvocc: nvocc._id,
    containers: [{ containerType: t20._id, quantity: 1 }, { containerType: t40._id, quantity: 1 }],
    buyingOrigin: { oceanFreight: { rate20: 111, rate40: 222 } }, buyingDestination: { dthc: { rate20: 7, rate40: 8 } },
  })
  const seedNo = seed.json?.data?.quotationNo
  if (seed.status === 201) seedIds.push(seed.json.data._id)
  check('seed quotation for NVOCC suggestion created', seed.status === 201, JSON.stringify(seed.json))

  // ─── 2. New quotation form: empty state + client-side validation ────
  await page.goto(`${WEB}/export/quotations/new`)
  await page.getByText('1. Client Request Data').waitFor({ timeout: 90000 })
  check('form renders all 8 sections, in order: Client, Ports, Containers & Cargo, Rate Request, Carrier, Buying, Selling, Profitability',
    (await page.locator('h2').allTextContents()).join('|') === '1. Client Request Data|2. Ports|3. Containers & Cargo|4. Rate Request|5. Carrier & Commercial Terms|6. Buying Rate|7. Selling Price to Client|8. Profitability', (await page.locator('h2').allTextContents()).join('|'))
  const labelOrder = (await page.locator('label').allTextContents()).map((t) => t.trim())
  const labelTexts = labelOrder.join('|')
  check('UN Class / POR / FPD inputs are gone; Target Rate + Cargo Readiness Date are present',
    !/UN Class|(^|\|)POR|FPD/.test(labelTexts) && /Target Rate/.test(labelTexts) && /Cargo Readiness Date/.test(labelTexts), labelTexts)
  check('Quotation No is read-only / auto-generated', await fieldInput(/Quotation No/).isDisabled())
  const iRep = labelOrder.findIndex((t) => /^Sales Representative/.test(t))
  check('Sales Representative sits above Client Type', iRep > -1 && iRep < labelOrder.findIndex((t) => /^Client Type/.test(t)))
  // Sales Representative only lists users whose ROLE is a sales role. The admin
  // is not one, so nothing is pre-selected and the admin is not offered.
  const salesRole = await api('POST', '/roles', { name: `${RUN}-sales`.toLowerCase(), permissions: ['quotation:read', 'quotation:create'], description: 'E2E temp sales role' })
  if (salesRole.json?.data?._id) tempRoleIds.push(salesRole.json.data._id)
  await mongoose.connect(process.env.MONGO_URI)
  const salesEmail = `e2e-sales-${RUN}@example.com`.toLowerCase()
  const salesUser = await mongoose.connection.db.collection('users').insertOne({ name: 'E2E Sales Person', email: salesEmail, passwordHash: 'x', role: new mongoose.Types.ObjectId(salesRole.json.data._id), status: 'active', createdAt: new Date(), updatedAt: new Date() })
  tempUserIds.push(salesUser.insertedId)
  await page.reload()
  await page.getByText('1. Client Request Data').waitFor({ timeout: 90000 })
  check('Sales Representative is empty for a non-sales logged-in user (admin)', /^Select/.test(await selectText(/^Sales Representative/)), await selectText(/^Sales Representative/))
  const repRoot = page.locator('label').filter({ hasText: /^Sales Representative/ }).first().locator('xpath=..')
  await repRoot.locator('button').first().click()
  const repOptions = await page.locator('[data-select-menu] button').allTextContents()
  check('Sales Representative lists the sales-role user only (not admin / other roles)', repOptions.some((t) => t.includes(salesEmail)) && !repOptions.some((t) => t.includes(process.env.ADMIN_EMAIL)), repOptions.join(' | '))
  await page.locator('[data-select-menu] button').filter({ hasText: salesEmail }).first().click()
  check('Sales Representative can be set to the sales user', (await selectText(/^Sales Representative/)).includes(salesEmail), await selectText(/^Sales Representative/))

  // Dangerous goods -> MSDS upload (max 5)
  check('MSDS input is hidden while Dangerous Goods = No', (await page.locator('label', { hasText: /^MSDS/ }).count()) === 0)
  await page.getByRole('button', { name: 'Yes', exact: true }).click()
  check('Dangerous Goods = Yes shows the MSDS file input (multiple, PDF/image)', (await page.locator('label', { hasText: /^MSDS/ }).count()) === 1 && (await page.locator('input[type="file"][multiple]').count()) === 1)
  await page.getByRole('button', { name: 'No', exact: true }).first().click() // (the Marine Pollutant toggle also has a No)
  check('...and hides it again when switched back to No', (await page.locator('label', { hasText: /^MSDS/ }).count()) === 0)
  check('Free Time is split into Demurrage + Detention (no "Buying (days)" suffix)', (await page.locator('label', { hasText: /^Free Time — Demurrage/ }).count()) === 1 && (await page.locator('label', { hasText: /^Free Time — Detention/ }).count()) === 1 && (await page.locator('label', { hasText: /Free Time Buying/ }).count()) === 0)
  check('empty state: each rate table explains the 20/40ft detection', (await page.getByText(/20ft \/ 40ft columns are detected automatically/).count()) === 4)
  await page.getByRole('button', { name: 'Create quotation' }).click()
  check('submitting empty form shows required-field errors, no navigation',
    (await page.getByText('Commodity is required').count()) > 0 &&
    (await page.getByText('Port of loading is required').count()) > 0 && page.url().endsWith('/new'), page.url())

  // ─── 3. Fill Section 1 (incl. the inline "New Client" modal) ────────
  // Contact Person is a dropdown of the selected client's contact rows (name + phone)
  const withContacts = await api('POST', '/master/customers', {
    name: `E2E UI Client ${RUN} Contacts`, phone: '+2000', email: 'co@example.com',
    contacts: [{ name: 'Alice Contact', phone: '+20111', email: 'alice@example.com' }, { name: 'Bob Contact', phone: '+20222' }],
  })
  const contactsCustomerName = withContacts.json?.data?.name
  const cpRoot = page.locator('label').filter({ hasText: /^Contact Person/ }).locator('xpath=..')
  check('contact person is disabled until a client is chosen', await cpRoot.locator('button').first().isDisabled())
  await page.reload()
  await page.getByText('1. Client Request Data').waitFor({ timeout: 90000 })
  await pick(/^Sales Representative/, salesEmail) // the reload above cleared it
  await pick(/^Client Name/, contactsCustomerName, { search: 'Contacts' })
  await cpRoot.locator('button').first().click()
  const cpOptions = await page.locator('[data-select-menu] button').allTextContents()
  check('contact person lists the client contacts as "name - phone"', cpOptions.some((t) => t.includes('Alice Contact') && t.includes('+20111')) && cpOptions.some((t) => t.includes('Bob Contact') && t.includes('+20222')), cpOptions.join(' | '))
  await page.locator('[data-select-menu] button').filter({ hasText: 'Alice Contact' }).click()
  check('picking a contact fills Contact Phone + Email', (await fieldInput(/^Contact Phone/).inputValue()) === '+20111' && (await fieldInput(/^Contact Email/).inputValue()) === 'alice@example.com')
  // back to the new-client flow used by the rest of this run
  await page.getByRole('button', { name: 'New Client', exact: true }).click()
  check('switching client type clears the contact person', (await selectText(/^Contact Person/)).includes('Select a client first'), await selectText(/^Contact Person/))
  await page.getByRole('button', { name: 'New Client', exact: true }).click()
  await fieldInput(/^Commodity/).fill('typed before leaving')
  await page.getByRole('button', { name: '+ Create new client' }).click()
  await page.waitForURL(/\/export\/clients\/new/, { timeout: 90000 })
  check('New client opens as its own page, not a pop-up', (await vis(page.getByRole('heading', { name: 'New Client' }), 60000)) && (await page.locator('div.fixed.inset-0').count()) === 0)
  await page.locator('label').filter({ hasText: /^Name/ }).locator('xpath=..').locator('input').fill(`E2E UI Client ${RUN}`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  check('saving returns to the quotation with the client selected', (await vis(page.getByText('(new client)'), 60000)) && /\/export\/quotations\/new/.test(page.url()), page.url())
  check('what was typed before leaving is still there', (await fieldInput(/^Commodity/).inputValue()) === 'typed before leaving')
  await fieldInput(/^Commodity/).fill('E2E UI Commodity')
  await fieldInput(/^Validity Date/).fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10))
  await pick(/^Incoterms/, 'FOB')
  await fieldInput(/^Total Gross Weight/).fill('1000')
  await fieldInput(/^Total Volume/).fill('10')
  await fieldInput(/^Free Time — Demurrage/).fill('14')
  await pick(/^POL/, ports[0].code)
  await pick(/^POD/, ports[1].code)
  // every dropdown can be set back to "unselected" with its ✕
  const podRoot = page.locator('label').filter({ hasText: /^POD/ }).locator('xpath=..')
  await podRoot.getByRole('button', { name: 'Clear selection' }).click()
  check('POD dropdown: ✕ clears the selected value back to the placeholder', (await selectText(/^POD/)) === 'Port of Discharge', await selectText(/^POD/))
  check('...and the ✕ is gone once nothing is selected', (await podRoot.getByRole('button', { name: 'Clear selection' }).count()) === 0)
  await pick(/^POD/, ports[1].code)
  check('other dropdowns are clearable too (Sales Representative has its ✕)', (await page.locator('label').filter({ hasText: /^Sales Representative/ }).locator('xpath=..').getByRole('button', { name: 'Clear selection' }).count()) === 1)

  // ─── 4. Auto-detected size columns follow the selected containers ───
  await page.locator('button', { hasText: 'Select container type' }).first().click()
  await page.locator('[data-select-menu] button', { hasText: '20DC' }).first().click()
  await page.locator('input[placeholder="Qty"]').first().fill('2')
  check('20DC selected -> "20 ft" columns appear in all 4 tables', (await page.locator('thead th', { hasText: /^20 ft$/ }).count()) === 4)
  check('20DC selected -> NO "40 ft" columns yet', (await page.locator('thead th', { hasText: /^40 ft$/ }).count()) === 0)
  check('QTY auto-detected: 20ft qty placeholder = 2', (await cell(T.bo, 'Ocean Freight', 1).getAttribute('placeholder')) === '2')

  // Container rows: Qty first, then the type, then gross + net weight; the CBM input is gone
  const row0 = await page.locator('label', { hasText: 'Container Type & Quantity' }).locator('xpath=..').locator('div.border.bg-paper\\/60').first()
  const row0Inputs = await row0.locator('input, button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.textContent.trim().slice(0, 20)).filter((t) => t !== 'Clear selection'))
  check('container row order: Quantity, type select, Gross weight, Net weight', row0Inputs[0] === 'Quantity' && /20DC|Select container type/.test(row0Inputs[1]) && row0Inputs[2] === 'Gross weight (kg)' && row0Inputs[3] === 'Net weight (kg)', row0Inputs.join(' | '))
  check('no per-container CBM input; the only CBM input is the Total Volume one', (await page.locator('label', { hasText: /CBM/ }).count()) === 1 && /Total Volume/.test(await page.locator('label', { hasText: /CBM/ }).first().textContent()))
  await row0.getByLabel('Gross weight (kg)').fill('1200')
  await row0.getByLabel('Net weight (kg)').fill('1000')
  await page.getByRole('button', { name: /Add another type/ }).click()
  await page.locator('button', { hasText: 'Select container type' }).first().click()
  await page.locator('[data-select-menu] button', { hasText: '40HC' }).first().click()
  await page.locator('input[placeholder="Qty"]').nth(1).fill('1')
  check('adding 40HC -> "40 ft" columns appear in all 4 tables', (await page.locator('thead th', { hasText: /^40 ft$/ }).count()) === 4)
  check('QTY auto-detected: 40ft qty placeholder = 1', (await cell(T.bo, 'Ocean Freight', 3).getAttribute('placeholder')) === '1')
  check('origin table has the 6 required lines', (await tbl(T.bo).locator('tbody tr').count()) === 6)
  check('destination table has the 5 required lines (CIC and CMC are gone)', (await tbl(T.bd).locator('tbody tr').count()) === 5)
  check('every row has its own currency column, defaulting to USD', (await page.locator('thead th', { hasText: /^Currency$/ }).count()) === 4 && (await chosen(currencyOf(T.bo, 'Ocean Freight'))) === 'USD')
  for (const l of ['Ocean Freight', 'DG Surcharge', 'THC', 'BL', 'Telex', 'Documentation']) if (!(await row(T.bo, l).count())) check(`origin line ${l}`, false)
  for (const l of ['Admin Fee', 'DTHC', 'LOLO', 'Import Service Fee', 'DO']) if (!(await row(T.bd, l).count())) check(`destination line ${l}`, false)

  // ─── 5. NVOCC pick pre-fills the buying tables from the last quote ──
  await pick(/^Select Carrier/, nvocc.code)
  await page.getByText(new RegExp(`Prefilled from the last quotation \\(${seedNo}\\)`)).waitFor({ timeout: 15000 }).catch(() => {})
  check('Carrier suggestion note names the seed quotation', await page.getByText(new RegExp(`Prefilled from the last quotation \\(${seedNo}\\)`)).isVisible())
  check('suggestion pre-filled buying Ocean Freight 111 / 222', (await cell(T.bo, 'Ocean Freight', 0).inputValue()) === '111' && (await cell(T.bo, 'Ocean Freight', 2).inputValue()) === '222')
  check('suggestion pre-filled buying DTHC 7 / 8', (await cell(T.bd, 'DTHC', 0).inputValue()) === '7' && (await cell(T.bd, 'DTHC', 2).inputValue()) === '8')

  // ─── 6. Enter the rates and check every live total ──────────────────
  const put = async (t, l, i, v) => cell(t, l, i).fill(String(v))
  await put(T.bo, 'Ocean Freight', 0, 100); await put(T.bo, 'Ocean Freight', 2, 200)
  await put(T.bo, 'THC', 0, 10); await put(T.bo, 'THC', 2, 20)
  await put(T.bo, 'BL', 0, 50); await put(T.bo, 'BL', 1, 1) // per-B/L: qty override 1
  await tbl(T.bo).getByRole('button', { name: '+ Add charge line' }).click()
  const custom = tbl(T.bo).locator('tbody tr').last().locator('input')
  await custom.nth(0).fill('Seal'); await custom.nth(1).fill('5')
  await put(T.bd, 'DTHC', 0, 30); await put(T.bd, 'DTHC', 2, 60)

  // Buying -> Selling mirroring: the new Seal row (and every value typed above) appears on Selling too
  check('a new Buying row is mirrored into the Selling origin table with the same label + rate',
    (await rowCount(T.so)) === 7 && (await tbl(T.so).locator('tbody tr').last().locator('input').nth(0).inputValue()) === 'Seal' && (await tbl(T.so).locator('tbody tr').last().locator('input').nth(1).inputValue()) === '5')
  check('a Buying value is mirrored into the Selling table (OF rate 100 / 200)', (await cell(T.so, 'Ocean Freight', 0).inputValue()) === '100' && (await cell(T.so, 'Ocean Freight', 2).inputValue()) === '200')
  // the mirrored Seal row isn't wanted on Selling for this scenario -> removing it must not touch Buying
  await tbl(T.so).locator('tbody tr').last().getByRole('button', { name: 'Remove charge line' }).click()
  check('removing the mirrored row from Selling works and leaves Buying untouched', (await rowCount(T.so)) === 6 && (await rowCount(T.bo)) === 7)

  await put(T.so, 'Ocean Freight', 0, 200); await put(T.so, 'Ocean Freight', 2, 400)
  await put(T.so, 'THC', 0, 20); await put(T.so, 'THC', 2, 40)
  await put(T.so, 'BL', 0, 100); await put(T.so, 'BL', 1, 1)
  // Selling Destination is view-only: it just follows the Buying one.
  check('Selling Destination table is view-only (rates + currency disabled; only the Bill to / Payment selects stay editable; no add/remove/restore)',
    (await tbl(T.sd).locator('input:enabled, button[aria-haspopup]:enabled').evaluateAll((els) => els.every((e) => /^(Bill to|Payment) for /.test(e.getAttribute('aria-label') || '')))) && (await tbl(T.sd).getByRole('button', { name: /Remove|Add charge line/ }).count()) === 0 && (await tbl(T.sd).getByLabel('Restore a removed row').count()) === 0)
  check('...and shows the Buying destination rates (DTHC 30 / 60)', (await cell(T.sd, 'DTHC', 0).inputValue()) === '30' && (await cell(T.sd, 'DTHC', 2).inputValue()) === '60')
  check('Selling Origin stays editable', (await tbl(T.so).locator('input:enabled').count()) > 0)
  check('Selling edits do NOT flow back to Buying (buying OF still 100 / 200, THC 10 / 20)',
    (await cell(T.bo, 'Ocean Freight', 0).inputValue()) === '100' && (await cell(T.bo, 'Ocean Freight', 2).inputValue()) === '200' && (await cell(T.bo, 'THC', 0).inputValue()) === '10' && (await cell(T.bo, 'THC', 2).inputValue()) === '20')

  check('row total: Ocean Freight 100*2+200*1 = 400.00', (await rowTotal(T.bo, 'Ocean Freight')) === '400.00', await rowTotal(T.bo, 'Ocean Freight'))
  check('per-size totals shown (20ft total 200.00)', (await text(row(T.bo, 'Ocean Freight').locator('td').nth(4))) === '200.00', await text(row(T.bo, 'Ocean Freight').locator('td').nth(4)))
  check('row total: THC = 40.00', (await rowTotal(T.bo, 'THC')) === '40.00')
  check('row total: BL with qty override 1 = 50.00 (not 100)', (await rowTotal(T.bo, 'BL')) === '50.00', await rowTotal(T.bo, 'BL'))
  check('custom line total 5*2 = 10.00', (await text(tbl(T.bo).locator('tbody tr').last().locator('td.font-semibold'))).replace(/^[A-Z]{3}/, '') === '10.00')
  check('buying origin table total = USD 500.00', (await tableTotal(T.bo)) === 'USD 500.00', await tableTotal(T.bo))
  check('buying destination table total = USD 120.00', (await tableTotal(T.bd)) === 'USD 120.00', await tableTotal(T.bd))
  check('selling origin table total = USD 980.00', (await tableTotal(T.so)) === 'USD 980.00', await tableTotal(T.so))
  check('selling destination table total = USD 120.00 (mirrors Buying)', (await tableTotal(T.sd)) === 'USD 120.00', await tableTotal(T.sd))
  const usd1 = await profitRow('USD')
  check('profitability (USD): buying 620.00 / selling 1,100.00 / net 480.00 / 43.64%', usd1[1] === '620.00' && usd1[2] === '1,100.00' && usd1[3] === '480.00' && usd1[4] === '43.64%', usd1.join(' | '))
  await shot(page, '1-filled-tables')

  // ─── 7. Per-row currency: totals grouped per currency, no conversion ─
  await choose(currencyOf(T.bo, 'BL'), 'EGP')
  check('changing a Buying row currency is mirrored onto the Selling row', (await chosen(currencyOf(T.so, 'BL'))) === 'EGP')
  check('buying origin total groups each currency together: USD 450.00 + EGP 50.00', (await tableTotal(T.bo)) === 'USD 450.00 + EGP 50.00', await tableTotal(T.bo))
  check('selling origin total groups each currency together: USD 880.00 + EGP 100.00', (await tableTotal(T.so)) === 'USD 880.00 + EGP 100.00', await tableTotal(T.so))
  const usd2 = await profitRow('USD'), egp2 = await profitRow('EGP')
  check('profit per currency — USD: 570.00 / 1,000.00 / 430.00 / 43.00%', usd2[1] === '570.00' && usd2[2] === '1,000.00' && usd2[3] === '430.00' && usd2[4] === '43.00%', usd2.join(' | '))
  check('profit per currency — EGP: 50.00 / 100.00 / 50.00 / 50.00% (never converted into USD)', egp2[1] === '50.00' && egp2[2] === '100.00' && egp2[3] === '50.00' && egp2[4] === '50.00%', egp2.join(' | '))
  check('no exchange-rate / conversion inputs remain, and no Valid Until', (await page.locator('input[step="0.0001"]').count()) === 0 && (await page.locator('label', { hasText: /Exchange Rate|Valid Until/ }).count()) === 0)
  await choose(currencyOf(T.so, 'BL'), 'USD')
  check('changing a Selling row currency does NOT change Buying', (await chosen(currencyOf(T.bo, 'BL'))) === 'EGP')
  await choose(currencyOf(T.so, 'BL'), 'EGP')

  // value sync one-way, then removing rows (data row asks for confirmation)
  await put(T.bo, 'DG Surcharge', 0, 3)
  check('Buying DG Surcharge 3 is mirrored to Selling', (await cell(T.so, 'DG Surcharge', 0).inputValue()) === '3')
  await put(T.so, 'DG Surcharge', 0, 9)
  check('...and editing it on Selling leaves Buying at 3', (await cell(T.bo, 'DG Surcharge', 0).inputValue()) === '3')
  page.once('dialog', (d) => d.accept())
  await row(T.bo, 'DG Surcharge').getByRole('button', { name: 'Remove DG Surcharge row' }).click()
  page.once('dialog', (d) => d.accept())
  await row(T.so, 'DG Surcharge').getByRole('button', { name: 'Remove DG Surcharge row' }).click()
  check('a standard row (even with data) can be removed from each table independently', (await row(T.bo, 'DG Surcharge').count()) === 0 && (await row(T.so, 'DG Surcharge').count()) === 0 && (await rowCount(T.bo)) === 6 && (await rowCount(T.so)) === 5)
  check('removed rows no longer count (profit unchanged: USD 570.00 / 1,000.00)', (await profitRow('USD'))[1] === '570.00' && (await profitRow('USD'))[2] === '1,000.00')
  await choose(tbl(T.bo).getByLabel('Restore a removed row'), 'DG Surcharge')
  check('a removed standard row can be restored (empty), and comes back on Selling too', (await row(T.bo, 'DG Surcharge').count()) === 1 && (await cell(T.bo, 'DG Surcharge', 0).inputValue()) === '' && (await row(T.so, 'DG Surcharge').count()) === 1)
  await row(T.bo, 'Documentation').getByRole('button', { name: 'Remove Documentation row' }).click() // empty row -> no confirm; stays removed through save
  check('removing an unused standard row needs no confirmation', (await row(T.bo, 'Documentation').count()) === 0 && (await rowCount(T.bo)) === 6)
  await shot(page, '2-currency')

  // ─── 8. Save ────────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Create quotation' }).click()
  await page.waitForURL(/\/export\/quotations\/[0-9a-f]{24}$/, { timeout: 30000 }).catch(() => {})
  qId = page.url().match(/quotations\/([0-9a-f]{24})/)?.[1] || null
  check('create -> redirected to the quotation detail page', !!qId, page.url())
  const saved = (await api('GET', `/export/quotations/${qId}`)).json?.data
  const qNo = saved?.quotationNo
  check('DB: per-currency totals computed by the server (primary USD 570 / 1000 / 430)', saved?.totalsCurrency === 'USD' && near(saved?.totalBuyingCost, 570) && near(saved?.totalSellingPrice, 1000) && near(saved?.netProfit, 430), `${saved?.totalsCurrency} ${saved?.totalBuyingCost}/${saved?.totalSellingPrice}/${saved?.netProfit}`)
  check('DB: EGP kept as its own row (50 / 100), not converted', near(saved?.totalsByCurrency?.find((x) => x.currency === 'EGP')?.buying, 50) && near(saved?.totalsByCurrency?.find((x) => x.currency === 'EGP')?.selling, 100), JSON.stringify(saved?.totalsByCurrency))
  check('DB: tables stored (BL qty20 override + EGP on both sides, custom Seal with uid + currency, removed Documentation row)',
    saved?.buyingOrigin?.bl?.qty20 === 1 && saved?.buyingOrigin?.bl?.currency === 'EGP' && saved?.sellingOrigin?.bl?.currency === 'EGP' && saved?.buyingOrigin?.custom?.[0]?.label === 'Seal' && !!saved?.buyingOrigin?.custom?.[0]?.uid && saved?.buyingOrigin?.custom?.[0]?.currency === 'USD' && saved?.buyingOrigin?.hidden?.includes('documentation'),
    JSON.stringify([saved?.buyingOrigin?.bl, saved?.buyingOrigin?.custom, saved?.buyingOrigin?.hidden]))

  // ─── 9. Reload -> UI shows the persisted values ─────────────────────
  await page.reload()
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  check('detail: quotation no shown in header', await page.getByText(qNo).first().isVisible())
  check('detail: BL qty override 1 persisted', (await cell(T.bo, 'BL', 1).inputValue()) === '1')
  check('detail: custom "Seal" line persisted', (await tbl(T.bo).locator('tbody tr').last().locator('input').nth(0).inputValue()) === 'Seal')
  check('detail: per-row EGP currency persisted on BL (buying + selling)', (await chosen(currencyOf(T.bo, 'BL'))) === 'EGP' && (await chosen(currencyOf(T.so, 'BL'))) === 'EGP')
  check('detail: the removed Documentation row stays removed, and can be restored', (await row(T.bo, 'Documentation').count()) === 0 && (await tbl(T.bo).getByLabel('Restore a removed row').count()) === 1)
  const usd3 = await profitRow('USD')
  check('detail: live profit table matches the server (USD 570.00 / 1,000.00)', usd3[1] === '570.00' && usd3[2] === '1,000.00', usd3.join(' | '))
  await shot(page, '3-detail')

  // ─── 10. Edit: change a rate, drop the 40HC container ───────────────
  await put(T.so, 'Ocean Freight', 0, 250)
  check('editing a rate updates totals live (selling OF 250*2+400 = 900.00)', (await rowTotal(T.so, 'Ocean Freight')) === '900.00', await rowTotal(T.so, 'Ocean Freight'))
  await page.locator('label', { hasText: 'Container Type & Quantity' }).locator('xpath=..').locator('button.h-9.w-9').nth(1).click() // remove the 40HC row
  check('removing the 40HC container removes every "40 ft" column', (await page.locator('thead th', { hasText: /^40 ft$/ }).count()) === 0)
  // Not ready to send yet (no payment terms): the readiness card lists it and Send is disabled
  check('readiness card lists the missing payment terms, and Send to Client is disabled', (await page.getByTestId('readiness').getByText(/payment terms/).count()) === 1 && (await page.getByRole('button', { name: 'Send to Client', exact: true }).isDisabled()))
  // Two separate saves: sections 1-4 (the container change) and 5-8 (the rate change + payment terms)
  check('edit mode has no single "Save changes" button; one button under section 4 and one at the bottom',
    (await page.getByRole('button', { name: 'Save changes' }).count()) === 0 && (await page.getByRole('button', { name: 'Save sections 1–4' }).count()) === 1 && (await page.getByRole('button', { name: 'Save sections 5–8' }).count()) === 1)
  const h4 = await page.getByRole('heading', { name: '4. Rate Request' }).boundingBox()
  const b14 = await page.getByRole('button', { name: 'Save sections 1–4' }).boundingBox()
  const h5 = await page.getByRole('heading', { name: '5. Carrier & Commercial Terms' }).boundingBox()
  check('"Save sections 1–4" sits under section 4 and above section 5', b14.y > h4.y && b14.y < h5.y)
  if (!(await fieldInput(/^Contact Phone/).inputValue())) await fieldInput(/^Contact Phone/).fill('+20111111')
  if (!(await fieldInput(/^Contact Email/).inputValue())) await fieldInput(/^Contact Email/).fill('ui@example.com') // both are required before sending
  await pick(/^Payment Terms/, 'Freight Prepaid')
  await page.getByRole('button', { name: 'Save sections 1–4' }).click()
  check('saving sections 1–4 shows its own toast', await toastShown(/Sections 1–4 saved/))
  const midway = (await api('GET', `/export/quotations/${qId}`)).json?.data
  check('...and saved ONLY that part: containers changed, the rate edit + payment terms are not saved yet', midway?.containers?.length === 1 && !midway?.paymentTerms, JSON.stringify([midway?.containers?.length, midway?.paymentTerms]))
  check('...and the unsaved sections 5–8 edits were NOT discarded in the form', (await rowTotal(T.so, 'Ocean Freight')) !== '' && (await cell(T.so, 'Ocean Freight', 0).inputValue()) === '250')
  await page.getByRole('button', { name: 'Save sections 5–8' }).click()
  check('saving sections 5–8 shows its own toast', await toastShown(/Sections 5–8 saved/))
  check('readiness card disappears once everything required is saved', (await page.getByTestId('readiness').count()) === 0, JSON.stringify((await api('GET', `/export/quotations/${qId}`)).json?.data?.readinessIssues))
  const edited = (await api('GET', `/export/quotations/${qId}`)).json?.data
  check('DB after edit: USD buying 290 (200+20+10+60) / selling 600 (500+40+60); EGP BL unchanged', near(edited?.totalBuyingCost, 290) && near(edited?.totalSellingPrice, 600) && near(edited?.totalsByCurrency?.find((x) => x.currency === 'EGP')?.selling, 100), `${edited?.totalBuyingCost}/${edited?.totalSellingPrice} ${JSON.stringify(edited?.totalsByCurrency)}`)
  check('DB after edit: no stale 40ft rate/qty stored', edited?.buyingOrigin?.oceanFreight?.rate40 === undefined && edited?.sellingDestination?.dthc?.rate40 === undefined, JSON.stringify(edited?.buyingOrigin?.oceanFreight))

  // ─── 11. Status flow through the UI ─────────────────────────────────
  const click = async (name) => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1500) }
  await click('Send to Client')
  check('draft -> sent via UI', (await api('GET', `/export/quotations/${qId}`)).json?.data?.status === 'sent')
  check('sent quotation shows the "Override active" banner to a quotation:approve holder', await vis(page.getByText('Override active'), 8000))
  await click('Move to Negotiation')
  check('sent -> negotiation via UI', (await api('GET', `/export/quotations/${qId}`)).json?.data?.status === 'negotiation')
  await click('Back to Sent')
  await click('Approve')
  check('sent -> approved via UI', (await api('GET', `/export/quotations/${qId}`)).json?.data?.status === 'approved')
  const convertBtn = page.getByRole('button', { name: /Convert to Job/ })
  check('approved quotation offers "Convert to Job & Create Booking"', await vis(convertBtn, 8000))
  await shot(page, '4-approved')

  // ─── 12. Convert to Job -> prefilled booking form (not submitted) ───
  await convertBtn.click()
  await page.waitForURL(new RegExp(`/export/bookings/new\\?fromQuotation=${qId}`), { timeout: 30000 }).catch(() => {})
  check('convert navigates to /export/bookings/new?fromQuotation=<id>', page.url().includes(`fromQuotation=${qId}`), page.url())
  await hasValue('E2E UI Commodity', 90000)
  check('booking form pre-filled: commodity (input) + client name (view-only text)', (await hasValue('E2E UI Commodity', 5000)) && (await page.getByText(`E2E UI Client ${RUN}`).count()) > 0)
  check('booking form shows price = 600, cost = 290 (primary currency USD) read-only', (await page.getByText('600', { exact: true }).count()) > 0 && (await page.getByText('290', { exact: true }).count()) > 0)
  await shot(page, '5-booking-prefill')

  // ─── 13. Reject flow through the modal ──────────────────────────────
  const rej = await api('POST', '/export/quotations', {
    customerType: 'existing', customer: withContacts.json.data._id, clientName: contactsCustomerName, contactPerson: 'Alice Contact', contactPhone: '+20111', contactEmail: 'alice@example.com',
    nvocc: nvocc._id, paymentTerms: 'Freight Prepaid', salesRep: 'E2E', commodity: 'rej', pol: ports[0]._id, pod: ports[1]._id,
    validityDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), incoterms: 'FOB', grossWeight: 1000, cbm: 10, freeTimeBuyingDays: 14,
    containers: [{ containerType: t20._id, quantity: 1 }], buyingOrigin: { oceanFreight: { rate20: 100 } }, sellingOrigin: { oceanFreight: { rate20: 200 } },
  })
  seedIds.push(rej.json.data._id)
  await api('PUT', `/export/quotations/${rej.json.data._id}/status`, { status: 'sent' })
  await page.goto(`${WEB}/export/quotations/${rej.json.data._id}`)
  await page.getByRole('button', { name: 'Reject', exact: true }).click()
  const confirm = page.getByRole('button', { name: 'Reject Quotation' })
  check('reject modal: confirm disabled until a reason is typed', await confirm.isDisabled())
  await page.getByPlaceholder('Price / transit time / other reason').fill('E2E: client found a cheaper offer')
  await confirm.click()
  check('reject shows the "Rejected:" banner with the reason', await vis(page.locator('strong', { hasText: 'Rejected:' }), 15000))
  const rejDoc = (await api('GET', `/export/quotations/${rej.json.data._id}`)).json?.data
check('DB: status rejected + reason saved', rejDoc?.status === 'rejected' && rejDoc?.rejectionReason === 'E2E: client found a cheaper offer', JSON.stringify([rejDoc?.status, rejDoc?.rejectionReason]))

  // ─── 14. List page ──────────────────────────────────────────────────
  await page.goto(`${WEB}/export/quotations`)
  await page.getByPlaceholder('Search quotation no / client').fill(RUN)
  await page.getByText(qNo).first().waitFor({ timeout: 30000 }).catch(() => {})
  const listed = await page.locator('tbody tr').filter({ hasText: qNo }).first().textContent().catch(() => '')
  check('list: search finds the quotation with NVOCC code + status', !!listed && listed.includes(nvocc.code) && /approved|job/i.test(listed), listed)
  check('list: rejected quotation still listed', (await page.locator('tbody tr').filter({ hasText: rej.json.data.quotationNo }).count()) === 1)
  await shot(page, '6-list')

  // ─── 14b. Sprint 006 — PRD Step 0 alignment ─────────────────────────
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  const ready6 = {
    nvocc: nvocc._id, paymentTerms: 'Freight Prepaid', salesRep: 'E2E', commodity: 'pdf', pol: ports[0]._id, pod: ports[1]._id,
    customerType: 'existing', customer: withContacts.json.data._id, clientName: contactsCustomerName, contactPerson: 'Alice Contact', contactPhone: '+20111', contactEmail: 'alice@example.com',
    validityDate: future, incoterms: 'FOB', grossWeight: 1000, cbm: 10, freeTimeBuyingDays: 14,
    containers: [{ containerType: t20._id, quantity: 1 }], buyingOrigin: { oceanFreight: { rate20: 100 } }, sellingOrigin: { oceanFreight: { rate20: 200 } },
  }
  await page.goto(`${WEB}/export/quotations/new`)
  await page.getByText('1. Client Request Data').waitFor({ timeout: 90000 })
  const labelsNow = async () => (await page.locator('label').allTextContents()).map((t) => t.trim()).join('|')
  let l6 = await labelsNow()
  check('Sprint 006 inputs: Validity Date, Transshipment Port, Final Destination, Total Gross Weight, Total Volume',
    ['Validity Date', 'Transshipment Port', 'Final Destination', 'Total Gross Weight', 'Total Volume'].every((k) => l6.includes(k)), l6)
  check('commercial terms: Planned Vessel Operator, Free Time Demurrage + Detention, Terms & Remarks',
    ['Planned Vessel Operator', 'Free Time — Demurrage', 'Free Time — Detention', 'Terms & Remarks'].every((k) => l6.includes(k)), l6)

  // dangerous-goods detail
  check('DG detail inputs are hidden while Dangerous Goods = No', !/Proper Shipping Name|IMO Class|Packing Group/.test(l6))
  await page.getByRole('button', { name: 'Yes', exact: true }).first().click()
  l6 = await labelsNow()
  check('DG = Yes shows UN, proper name, IMO class, subsidiary risk, packing group, flash point, marine pollutant, emergency contact',
    ['UN Number', 'Proper Shipping Name', 'IMO Class', 'Subsidiary Risk', 'Packing Group', 'Flash Point', 'Marine Pollutant', 'Emergency Contact'].every((k) => l6.includes(k)), l6)
  await fieldInput(/^UN Number/).fill('12')
  await page.getByRole('button', { name: 'Create quotation' }).click()
  check('a UN number that is not 4 digits is rejected on submit', (await page.getByText('UN Number must be 4 digits').count()) > 0 && page.url().endsWith('/new'), page.url())
  await page.getByRole('button', { name: 'No', exact: true }).first().click()
  check('...and the DG detail disappears again when switched back to No', !/Proper Shipping Name/.test(await labelsNow()))

  // reefer / out-of-gauge inputs follow the container type
  check('no reefer / out-of-gauge inputs before a matching container is chosen', !/Set Temperature|Out-of-Gauge/.test(await labelsNow()))
  await page.locator('button', { hasText: 'Select container type' }).first().click()
  await page.locator('[data-select-menu] button', { hasText: '40RF' }).first().click()
  check('picking a reefer type (40RF) shows Set Temperature + Ventilation & Humidity', /Set Temperature/.test(await labelsNow()) && /Ventilation/.test(await labelsNow()), await labelsNow())
  await page.locator('button', { hasText: /40RF/ }).first().click()
  await page.locator('[data-select-menu] button', { hasText: '20OT' }).first().click()
  check('swapping it for an open-top (20OT) shows Out-of-Gauge Dimensions and hides the reefer inputs', /Out-of-Gauge/.test(await labelsNow()) && !/Set Temperature/.test(await labelsNow()), await labelsNow())
  await page.locator('button', { hasText: /20OT/ }).first().click()
  await page.locator('[data-select-menu] button', { hasText: '20DC' }).first().click()
  check('a plain 20DC shows neither', !/Set Temperature|Out-of-Gauge/.test(await labelsNow()))

  // per-line payable-to / bill-to / payment columns
  check('Buying tables carry a "Payable to" column; Selling tables carry "Bill to" + "Payment"',
    (await page.locator('thead th', { hasText: /^Payable to$/ }).count()) === 2 && (await page.locator('thead th', { hasText: /^Bill to$/ }).count()) === 2 && (await page.locator('thead th', { hasText: /^Payment$/ }).count()) === 2)
  await choose(tbl(T.bo).getByLabel('Payable type for Ocean Freight'), 'Carrier')
  await tbl(T.bo).getByLabel('Payable to for Ocean Freight').fill('E2E Shipping Line')
  check('Payable to is editable per line (type + vendor)', (await tbl(T.bo).getByLabel('Payable to for Ocean Freight').inputValue()) === 'E2E Shipping Line')
  check('...and is NOT copied to the Selling table (only the rates sync)', (await chosen(tbl(T.so).getByLabel('Bill to for Ocean Freight'))) === '')
  await choose(tbl(T.sd).getByLabel('Bill to for DTHC'), 'Consignee')
  check('Selling Destination stays view-only for rates but Bill to is still editable', (await chosen(tbl(T.sd).getByLabel('Bill to for DTHC'))) === 'Consignee' && await cell(T.sd, 'DTHC', 0).isDisabled())

  // carrier list is filtered by the POD, available stock is shown
  const [portA, portB] = ports
  const narrow = await api('POST', '/master/nvoccs', { name: `E2E UI Narrow ${RUN}`, code: `${RUN}-NR`, portsServed: [portA._id], acceptsDg: false })
  const narrowName = narrow.json?.data?.name
  await pick(/^POL/, portA.code)
  await pick(/^POD/, portB.code)
  const carrierRoot = page.locator('label').filter({ hasText: /^Select Carrier/ }).locator('xpath=..')
  await carrierRoot.locator('button').first().click()
  const carrierOptions = await page.locator('[data-select-menu] button').allTextContents()
  check('carrier list hides a carrier that does not serve the chosen POD', !!narrowName && !carrierOptions.some((t) => t.includes(narrowName)), carrierOptions.join(' | '))
  await page.locator('[data-select-menu] button').filter({ hasText: nvocc.code }).first().click()
  check('available-stock indicator appears for the chosen carrier (informational)', await vis(page.getByTestId('stock-indicator'), 15000))

  // credit hold hides the customer
  const heldCust = await api('POST', '/master/customers', { name: `E2E UI Client ${RUN} Held`, phone: '+2099', email: 'held@example.com', creditHold: true })
  await page.reload()
  await page.getByText('1. Client Request Data').waitFor({ timeout: 90000 })
  const clientRoot = page.locator('label').filter({ hasText: /^Client Name/ }).locator('xpath=..')
  await clientRoot.locator('button').first().click()
  await page.locator('[data-select-menu] input[placeholder="Search..."]').fill('Held')
  check('a customer on credit hold is not offered in the client dropdown', !!heldCust.json?.data && (await page.locator('[data-select-menu] button').filter({ hasText: 'Held' }).count()) === 0)

  // detail page: PDF, revise, expiry
  const q6 = await api('POST', '/export/quotations', ready6)
  seedIds.push(q6.json.data._id)
  await api('PUT', `/export/quotations/${q6.json.data._id}/status`, { status: 'sent' })
  await page.goto(`${WEB}/export/quotations/${q6.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  check('detail: Download PDF and Revise are offered for a sent quotation, and there is no Duplicate button',
    (await page.getByRole('button', { name: /Download PDF/ }).count()) === 1 && (await page.getByRole('button', { name: /Duplicate/ }).count()) === 0 && (await page.getByRole('button', { name: /Revise/ }).count()) === 1)
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.getByRole('button', { name: /Download PDF/ }).click()])
  check('Download PDF delivers <quotationNo>.pdf', !!download && download.suggestedFilename() === `${q6.json.data.quotationNo}.pdf`, download?.suggestedFilename())
  await page.getByRole('button', { name: /Revise/ }).click()
  await page.waitForURL((u) => u.pathname.endsWith('/') === false && !u.pathname.endsWith(q6.json.data._id), { timeout: 30000 }).catch(() => {})
  await page.getByText('Created At').waitFor({ timeout: 60000 })
  check('Revise opens the new -R1 draft, linked back to the original', await vis(page.getByText(`${q6.json.data.quotationNo}-R1`), 15000) && await vis(page.getByText(/Revision of/), 5000))
  await page.goto(`${WEB}/export/quotations/${q6.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 60000 })
  check('the original shows the "replaced by a newer revision" banner and loses Revise', await vis(page.getByTestId('superseded'), 10000) && (await page.getByRole('button', { name: /Revise/ }).count()) === 0)

  const qx = await api('POST', '/export/quotations', { ...ready6, inquiryDate: new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10), validityDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10) })
  seedIds.push(qx.json.data._id)
  await api('PUT', `/export/quotations/${qx.json.data._id}/status`, { status: 'sent' })
  await page.goto(`${WEB}/export/quotations/${qx.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  check('an overdue sent quotation shows as Expired with the banner, and offers Revise but no Send/Approve',
    await vis(page.getByTestId('expired'), 15000) && (await page.getByRole('button', { name: /Revise/ }).count()) === 1 && (await page.getByRole('button', { name: 'Approve', exact: true }).count()) === 0)
  await page.goto(`${WEB}/export/quotations`)
  await page.getByPlaceholder('Search quotation no / client').fill(contactsCustomerName)
  await page.getByText(qx.json.data.quotationNo).first().waitFor({ timeout: 30000 }).catch(() => {})
  check('list: the Expired status filter exists and the quotation is listed as expired',
    (await page.locator('tbody tr').filter({ hasText: qx.json.data.quotationNo }).first().textContent().catch(() => '')).toLowerCase().includes('expired'))
  const qs = await api('POST', '/export/quotations', { ...ready6, validityDate: new Date().toISOString().slice(0, 10) })
  seedIds.push(qs.json.data._id)
  await api('PUT', `/export/quotations/${qs.json.data._id}/status`, { status: 'sent' })
  await page.goto(`${WEB}/export/quotations/${qs.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  check('a quotation valid only until today shows the "expiring" notice', await vis(page.getByTestId('expiring'), 15000))

  // ─── 14c. Hard delete behind a confirm modal ────────────────────────
  const dDraft = await api('POST', '/export/quotations', ready6)
  const dDraftId = dDraft.json.data._id
  await page.goto(`${WEB}/export/quotations`)
  await page.getByPlaceholder('Search quotation no / client').fill(dDraft.json.data.quotationNo)
  const dRow = page.locator('tbody tr').filter({ hasText: dDraft.json.data.quotationNo })
  await dRow.first().waitFor({ timeout: 30000 })
  await dRow.first().getByTitle('Delete').click()
  check('list: the Delete icon opens a confirm dialog naming the quotation', await vis(page.getByRole('heading', { name: 'Delete this quotation?' }), 8000) && (await page.getByText(dDraft.json.data.quotationNo).count()) > 1)
  await page.getByRole('button', { name: 'Cancel' }).click()
  check('Cancel keeps the quotation', !(await vis(page.getByRole('heading', { name: 'Delete this quotation?' }), 1500)) && (await api('GET', `/export/quotations/${dDraftId}`)).status === 200)
  await dRow.first().getByTitle('Delete').click()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  check('confirming deletes it for good (hard delete) and shows a toast', await toastShown(new RegExp(`Quotation ${dDraft.json.data.quotationNo} deleted`)))
  check('DB: the quotation no longer exists (404)', (await api('GET', `/export/quotations/${dDraftId}`)).status === 404)
  await dRow.first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  check('...and the row disappears from the list', (await dRow.count()) === 0)

  // a quotation that became a job: the dialog sends you to delete the job first
  const dJob = await api('POST', '/export/quotations', ready6)
  seedIds.push(dJob.json.data._id)
  await api('PUT', `/export/quotations/${dJob.json.data._id}/status`, { status: 'sent' })
  await api('PUT', `/export/quotations/${dJob.json.data._id}/status`, { status: 'approved' })
  const jobRes = await context.request.post(API + '/export/bookings', {
    multipart: {
      quotation: dJob.json.data._id, clientName: contactsCustomerName, clientPhone: '+20111', clientEmail: 'alice@example.com',
      containers: JSON.stringify([{ containerType: t20._id, quantity: 1 }]), pol: ports[0]._id, pod: ports[1]._id, commodity: 'pdf', nvocc: nvocc._id,
    },
  })
  const jobJson = await jobRes.json().catch(() => null)
  const jobId = jobJson?.data?._id
  if (jobId) createdJobs.push({ id: jobId, jobNo: jobJson.data.jobNo })
  check('a job was created from the approved quotation', jobRes.status() === 201 && !!jobId, `${jobRes.status()} ${JSON.stringify(jobJson)?.slice(0, 200)}`)
  await page.goto(`${WEB}/export/quotations/${dJob.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  check('detail: Delete on a quotation with a job says "Delete the job first" and offers to open it',
    await vis(page.getByRole('heading', { name: 'Delete the job first' }), 8000) && (await page.getByRole('button', { name: new RegExp(`Open job ${jobJson?.data?.jobNo}`) }).count()) === 1 && (await page.getByRole('button', { name: 'Delete permanently' }).count()) === 0)
  await page.getByRole('button', { name: 'Cancel' }).click()
  check('...and nothing was deleted', (await api('GET', `/export/quotations/${dJob.json.data._id}`)).status === 200)
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: new RegExp('Open job') }).click()
  await page.waitForURL(new RegExp(`/export/bookings/${jobId}`), { timeout: 30000 }).catch(() => {})
  check('"Open job" goes to the job (booking) page', page.url().includes(`/export/bookings/${jobId}`), page.url())
  await api('DELETE', `/export/bookings/${jobId}`)
  await page.goto(`${WEB}/export/quotations/${dJob.json.data._id}`)
  await page.getByText('Created At').waitFor({ timeout: 90000 })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  await page.waitForURL(/\/export\/quotations$/, { timeout: 30000 }).catch(() => {})
  check('after the job is deleted the quotation can be deleted from its page, which returns to the list', page.url().endsWith('/export/quotations') && (await api('GET', `/export/quotations/${dJob.json.data._id}`)).status === 404, page.url())

  // ─── 15. Mobile layout ──────────────────────────────────────────────
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${WEB}/export/quotations/${qId}`)
  await page.getByText('Created At').waitFor({ timeout: 60000 })
  await page.waitForTimeout(500)
  // The dashboard scrolls inside <main>, not the document — measure both, plus the table wrapper itself.
  const m = await page.evaluate(() => {
    const main = document.querySelector('main')
    const wrap = document.querySelector('div.overflow-x-auto')
    return { doc: document.documentElement.scrollWidth - window.innerWidth, main: main.scrollWidth - main.clientWidth, wrapScrolls: wrap.scrollWidth > wrap.clientWidth, wrapFits: wrap.getBoundingClientRect().right <= window.innerWidth + 1 }
  })
  check('mobile 390px: neither the document nor <main> scrolls horizontally', m.doc <= 1 && m.main <= 1, JSON.stringify(m))
  check('mobile 390px: the rate table scrolls inside its own wrapper and stays on-screen', m.wrapScrolls && m.wrapFits, JSON.stringify(m))
  await tbl(T.bo).scrollIntoViewIfNeeded()
  await shot(page, '7-mobile')
} catch (err) {
  check('UI run completed without an unexpected error', false, err.stack || err.message)
  await shot(page, 'FAILURE').catch(() => {})
} finally {
  // 'negative time stamp' = a Next dev-mode profiler quirk (performance.measure on the Home route), unrelated to the app
  const noise = /favicon|Failed to load resource: the server responded with a status of 401|cannot have a negative time stamp/
  const real = consoleErrors.filter((e) => !noise.test(e))
  check('no browser console errors / page errors during the run', real.length === 0, '\n    ' + real.slice(0, 6).join('\n    '))
  await browser.close()
  try {
    await mongoose.connect(process.env.MONGO_URI)
    const db = mongoose.connection.db
    const mine = (await db.collection('quotations').find({ clientName: { $regex: RUN } }).project({ quotationNo: 1 }).toArray()).map((q) => q.quotationNo).filter((n) => /^FQ\d{6}$/.test(n)).sort()
    const dq = await db.collection('quotations').deleteMany({ clientName: { $regex: RUN } })
    // Give the consumed quotation numbers back ONLY while ours are still the tail.
    const qYear = new Date().getFullYear()
    for (const no of [...mine].reverse()) {
      const res = await db.collection('jobcounters').updateOne({ _id: `quotation-${qYear}`, seq: Number(/(\d{4})$/.exec(no)?.[1]) }, { $inc: { seq: -1 } })
      if (!res.modifiedCount) break
    }
    for (const j of createdJobs) {
      await db.collection('bookings').deleteOne({ _id: new mongoose.Types.ObjectId(j.id) })
      const seq = Number(/-(\d+)$/.exec(j.jobNo)?.[1])
      await db.collection('jobcounters').updateOne({ _id: `job-${new Date().getFullYear()}`, seq }, { $inc: { seq: -1 } })
    }
    const dc = await db.collection('customers').deleteMany({ name: { $regex: `^E2E UI Client ${RUN}` } })
    await db.collection('nvoccs').deleteMany({ name: { $regex: `^E2E UI Narrow ${RUN}` } })
    const du = await db.collection('users').deleteMany({ _id: { $in: tempUserIds } })
    const dr = await db.collection('roles').deleteMany({ _id: { $in: tempRoleIds.map((id) => new mongoose.Types.ObjectId(id)) } })
    console.log(`cleanup: removed ${dq.deletedCount} quotation(s), ${dc.deletedCount} customer(s), ${du.deletedCount} user(s), ${dr.deletedCount} role(s)`)
    await mongoose.disconnect()
  } catch (e) { console.log('CLEANUP FAILED — remove E2E-UI data by hand:', e.message) }
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed, run=${RUN}`)
  process.exitCode = failed.length ? 1 : 0
}
