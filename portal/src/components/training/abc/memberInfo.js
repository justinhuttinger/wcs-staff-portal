// Display-only member extras shared by Club Home and Member Details.
// Services are invented from the member id so they're stable per member.
export function memberServices(m) {
  if (!m) return []
  const h = [...String(m.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7)
  const list = []
  if (m.membership_type === 'PREMIUM') list.push(['Tanning Unlimited', 'Unlimited', 'No Expiration'])
  if (h % 3 === 0) list.push(['PT 30 MIN', String(1 + (h % 8)), '12/31/2026'])
  if (h % 4 === 1) list.push(['Day One Session', '1', 'No Expiration'])
  return list
}
