const { test } = require('node:test')
const assert = require('node:assert/strict')
const { summarizeCatalog } = require('./catalog')

const row = (item_name, category, abc_unit_price, club_number) => ({ item_name, category, abc_unit_price, club_number })

test('keeps items stocked at 2+ clubs, uses the most common price, normalises names', () => {
  const out = summarizeCatalog([
    row('Energy Drink', 'Drinks', '3.50', '1'), row('energy drink ', 'Drinks', '3.50', '2'), row('Energy Drink', 'Drinks', '4.00', '3'),
    row('Only One Club', 'Snacks', '2.00', '1'),
    row('Bar', 'PROTEIN BARS', '3.00', '1'), row('Bar', 'PROTEIN BARS', '3.00', '2'),
  ])
  assert.deepEqual(out, [
    { name: 'Energy Drink', category: 'Drinks', price: 3.5 },
    { name: 'Bar', category: 'PROTEIN BARS', price: 3 },
  ])
})

test('loadCatalog pages past the 1000-row reply cap', async () => {
  const { loadCatalog } = require('./catalog')
  // 1500 rows: item N stocked at clubs A and B. A non-paging read would see only the first 1000.
  const all = []
  for (let i = 0; i < 750; i++) all.push(row('Late Item ' + i, 'Drinks', '2.00', 'A'), row('Late Item ' + i, 'Drinks', '2.00', 'B'))
  all.reverse()
  const ranges = []
  const query = {
    select() { return this }, in() { return this }, eq() { return this }, gt() { return this }, order() { return this },
    range(from, to) { ranges.push([from, to]); return Promise.resolve({ data: all.slice(from, Math.min(to + 1, 1000 * (ranges.length))), error: null }) },
  }
  const fake = { from: () => query }
  const out = await loadCatalog(fake, { fresh: true, perCategory: 1000 })
  assert.ok(ranges.length >= 2, 'read more than one page')
  assert.equal(out.length, 750)
})

test('drops zero/blank prices and unknown categories, caps each category', () => {
  const rows = []
  for (let i = 0; i < 200; i++) rows.push(row('Item ' + i, 'Drinks', '2.00', '1'), row('Item ' + i, 'Drinks', '2.00', '2'))
  rows.push(row('Chips', 'Snacks', '1.50', '1'), row('Chips', 'Snacks', '1.50', '2'))
  rows.push(row('Free', 'Drinks', '0', '1'), row('Free', 'Drinks', '0', '2'), row('Shirt', 'Apparel', '20', '1'), row('Shirt', 'Apparel', '20', '2'))
  const out = summarizeCatalog(rows, 50)
  assert.equal(out.filter(c => c.category === 'Drinks').length, 50)
  assert.ok(out.some(c => c.name === 'Chips'), 'a less-stocked category still makes the list')
  assert.ok(out.every(c => c.category !== 'Apparel' && c.price > 0))
})

test('summarizeCatalog keeps every item by default (no 40-per-category cap)', () => {
  const rows = []
  for (let i = 0; i < 120; i++) rows.push(row('Drink ' + i, 'Drinks', '3.00', 'A'), row('Drink ' + i, 'Drinks', '3.00', 'B'))
  assert.equal(summarizeCatalog(rows).length, 120)
})
