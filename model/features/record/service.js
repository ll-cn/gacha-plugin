import { POOLS } from '../../wish/banner.js'

/** 某个玩家所有池子的累计抽数与五星数 */
export function sumPool(player) {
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
}

// 综合各池，仅对比同群其他满足门槛的玩家，各玩家权重相同。
export function comparison(player, members) {
  const { total, star5 } = sumPool(player)
  if (total < 20 || star5 < 3) return '样本还少，累计满 20 抽并获得 3 次五星后再看趋势。'
  if (!members) return ''
  const peers = members.filter(p => String(p.uid) !== String(player.uid))
    .map(sumPool).filter(p => p.total >= 20 && p.star5 >= 3)
  if (peers.length < 3) return '同群可比较的旅行者不足 3 人，暂不评价运势。'
  const mean = peers.reduce((sum, p) => sum + p.total / p.star5, 0) / peers.length
  const diff = total / star5 - mean
  const ref = '本群其他 ' + peers.length + ' 位达标玩家'
  if (Math.abs(diff) < 1) return '你的平均出金抽数与' + ref + '的均值相近。'
  return '与' + ref + '相比，你平均每次出金' + (diff < 0 ? '少用 ' : '多用 ') + Math.abs(diff).toFixed(1) + ' 抽。'
}

export function personalRank(ranked, player) {
  const index = ranked.findIndex(p => String(p.uid) === String(player.uid))
  if (index < 0) {
    const { total, star5 } = sumPool(player)
    const need = []
    if (total < 20) need.push('完成 ' + (20 - total) + ' 抽')
    if (!star5) need.push('获得一次五星')
    return '你还需' + need.join('并') + '才能上榜。'
  }
  if (index >= 10) return '你在本群排第 ' + (index + 1) + ' 名。'
  const gap = ranked[index].avg - ranked[0].avg
  if (gap === 0) {
    if (ranked.length === 1) return ''
    const lead = ranked[1].avg - ranked[0].avg
    if (lead === 0) return '目前有 ' + ranked.filter(p => p.avg === ranked[0].avg).length + ' 位旅行者并列最欧。'
    return '相比第二名，你平均每次出金少用 ' + (lead < 0.05 ? '不到 0.1' : lead.toFixed(1)) + ' 抽。'
  }
  if (gap < 0.05) return '你的平均出金抽数与榜首相差不到 0.1 抽。'
  return '你的平均出金抽数比榜首多 ' + gap.toFixed(1) + ' 抽。'
}
