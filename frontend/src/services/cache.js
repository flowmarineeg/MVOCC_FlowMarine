import axios from 'axios'

// In-memory cache for reads, so re-opening a screen does not hit the server again.
//
// Freshness:
// - A write (POST / PUT / PATCH / DELETE) drops what it can have changed, before and after it runs.
//   A write that no rule covers drops everything.
// - Entries expire, to pick up what other users changed. Records that get edited expire sooner,
//   because saving on top of an old copy could overwrite someone else's change.
// - Parallel reads of the same thing share one request.
// - Never cached: the session and file downloads.
// The cache lives in memory only: a page reload or logout starts empty.
const LIST_TTL_MS = 3 * 60 * 1000
const RECORD_TTL_MS = 60 * 1000

const isRecord = (config) =>
  config.cache === false || // rows edited in place
  config.params?.booking || // the containers of one job
  /\/[a-f0-9]{24}(\/|$)/i.test(config.url) ||
  /^\/(audit-logs|settings\/)/.test(config.url)

// first match wins: [writes to, reads that become stale]. `null` = everything.
const AFFECTS = [
  [/^\/auth\/(login|logout)/, null],
  [/^\/auth\//, ['/team', '/audit-logs']], // own name / password
  [/^\/export\/quotations/, ['/export/', '/audit-logs']], // jobs show quotation data
  [/^\/export\/bookings/, ['/export/', '/master/containers', '/audit-logs']], // jobs move stock
  [/^\/master\//, ['/master/', '/export/', '/audit-logs']], // names and stock appear on quotations and jobs
  [/^\/(team|invitations|roles)/, ['/team', '/roles', '/permissions', '/audit-logs']],
  [/^\/settings\//, ['/settings/', '/audit-logs']],
]

const entries = new Map() // key -> { url, at, response }

export const clearCache = () => entries.clear()

const drop = (prefixes) => {
  if (!prefixes) return clearCache()
  for (const [key, entry] of entries) {
    if (prefixes.some((p) => entry.url.startsWith(p))) entries.delete(key)
  }
}
const invalidate = (url) => drop(AFFECTS.find(([rule]) => rule.test(url))?.[1] ?? null)

const network = axios.getAdapter(axios.defaults.adapter)
const copy = (res) => ({ ...res, data: structuredClone(res.data) }) // pages must not mutate the stored copy

export const cachedAdapter = async (config) => {
  const method = (config.method || 'get').toLowerCase()
  if (method !== 'get') {
    invalidate(config.url)
    try {
      return await network(config)
    } finally {
      invalidate(config.url) // again: something may have been read while the write was running
    }
  }
  if (config.responseType === 'blob') {
    const res = await network(config)
    // generating a B/L document is logged on the job
    if (/^\/export\/bookings\/[^/]+\/bl\//.test(config.url)) drop(['/export/bookings'])
    return res
  }
  if (/^\/auth\//.test(config.url)) return network(config)

  const key = axios.getUri(config)
  const ttl = isRecord(config) ? RECORD_TTL_MS : LIST_TTL_MS
  const hit = entries.get(key)
  if (hit && Date.now() - hit.at < ttl) return copy(await hit.response)

  // the promise is stored, not the answer, so parallel reads share one request
  const entry = { url: config.url, at: Date.now(), response: network(config) }
  entries.set(key, entry)
  try {
    return copy(await entry.response)
  } catch (err) {
    if (entries.get(key) === entry) entries.delete(key)
    throw err
  }
}
