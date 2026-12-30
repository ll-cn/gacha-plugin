import { POOLS } from '../../wish/banner.js'

/** 某个玩家所有池子的累计抽数与五星数 */
function sumPool(player) {
  const pools = Object.values(player.pools || {})
  return {
    total: pools.reduce((a, s) => a + (Number(s.total) || 0), 0),
    star5: pools.reduce((a, s) => a + (Number(s.star5) || 0), 0),
    miss: pools.reduce((a, s) => a + (Number(s.miss5) || 0), 0)
  }
}

export function statistics(player) {
  const { total, star5, miss } = sumPool(player)
  if (!total) return null
  const rate = ((star5 / total) * 100).toFixed(2)
  const avg = star5 ? (total / star5).toFixed(1) : '—'
  const missRate = star5 ? ((miss / star5) * 100).toFixed(0) : ''
  const sorted = player.stars5?.slice().sort((a, b) => a.pity - b.pity) || []
  const pools = []

  for (const [id, s] of Object.entries(player.pools || {})) {
    const n = Number(s.total) || 0
    if (!n) continue
    const s5 = Number(s.star5) || 0
    pools.push({
      name: POOLS[id]?.short || id,
      total: n,
      star5: s5,
      luck: s5 ? (n / s5).toFixed(1) : '—',
      p5: Number(s.p5) || 0
    })
  }

  return { total, star5, miss, rate, avg, missRate, sorted, pools }
}

export function leaderboard(members) {
  const players = members.map((p) => ({ uid: p.uid, ...sumPool(p) })).filter((p) => p.total >= 20 && p.star5 > 0)

  return players
    .map((p) => ({ ...p, avg: p.total / p.star5 }))
    .sort((a, b) => a.avg - b.avg)
    .slice(0, 10)
}
