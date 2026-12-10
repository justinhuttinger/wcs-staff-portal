// auth/src/services/training/catalog.js
// Real drink / snack / protein bar names and prices for the practice POS,
// read from inventory_items (synced from ABC) at attempt time. Never
// committed to the repo. Items stocked at 2+ clubs only, most common price.
const { fetchAll } = require('../../lib/supabaseFetchAll')

const CATEGORIES = ['Drinks', 'Snacks', 'PROTEIN BARS']

function summarizeCatalog(rows, perCategory = Infinity) {
  const byName = new Map()
  for (const r of rows || []) {
    if (!r || !CATEGORIES.includes(r.category)) continue
    const price = Math.round(Number(r.abc_unit_price) * 100) / 100
    const name = String(r.item_name || '').trim()
    if (!name || !(price > 0)) continue
    const key = name.toLowerCase()
    const e = byName.get(key) || { name, category: r.category, clubs: new Set(), prices: new Map() }
    e.clubs.add(r.club_number)
    e.prices.set(price, (e.prices.get(price) || 0) + 1)
    byName.set(key, e)
  }
  const seen = {}
  return [...byName.values()]
    .filter(e => e.clubs.size >= 2)
    .sort((a, b) => b.clubs.size - a.clubs.size || a.name.localeCompare(b.name))
    .filter((e) => { const k = e.category; seen[k] = (seen[k] || 0) + 1; return seen[k] <= perCategory })
    .map(e => ({
      name: e.name,
      category: e.category,
      price: [...e.prices.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0],
    }))
}

let cache = { at: 0, value: null }
const TTL_MS = 10 * 60 * 1000

// Pages past PostgREST's 1000-row cap (fetchAll), ordered so pages are stable.
async function loadCatalog(supabaseAdmin, { fresh = false, perCategory } = {}) {
  if (!fresh && cache.value && Date.now() - cache.at < TTL_MS) return cache.value
  const rows = await fetchAll(supabaseAdmin.from('inventory_items')
    .select('item_name, category, abc_unit_price, club_number')
    .in('category', CATEGORIES).eq('archived', false).gt('abc_unit_price', 0)
    .order('id', { ascending: true }))
  const value = summarizeCatalog(rows, perCategory)
  if (!fresh) cache = { at: Date.now(), value }
  return value
}

module.exports = { summarizeCatalog, loadCatalog, CATEGORIES }
