import { loadConfig } from '../../config.js'
import { POOLS } from '../../wish/banner.js'
import { groupPlayers, getPlayer } from '../../wish/store.js'
import { SPLIT, shortTime } from '../../wish/format.js'
import { TPL_RECORD } from '../../render.js'
import { replyCard, replyText } from '../../card.js'
import { menuButtons, recordButtons, shortcuts } from '../buttons.js'

import { leaderboard, statistics, personalRank, comparison } from './service.js'

/** 抽卡记录：默认最近 20 条四星及以上，带「五星」只看金 */
export async function record(e) {
  loadConfig()
  const player = getPlayer(e.group_id, e.user_id)
  const text = String(e.msg || '')
  const only5 = /五星|5星|金/.test(text)
  const cleaned = text.replace(/五星|5星|金/g, '')
  const page = Math.max(1, Number((cleaned.match(/\d+/) || [])[0]) || 1)

  const list = only5 ? player.stars5.slice().reverse() : player.records.slice().reverse()
  if (!list.length) {
    await replyText(e, only5 ? '还没有出过五星。' : '还没有抽卡记录。', only5 ? shortcuts.noGold : shortcuts.start, '发送「/祈愿帮助」查看玩法。')
    return true
  }

  const size = 20
  const totalPage = Math.ceil(list.length / size)
  const cur = Math.min(page, totalPage)
  const slice = list.slice((cur - 1) * size, cur * size)
  const hint = !only5 ? '只看五星发「/祈愿记录五星」'
    : cur < totalPage ? '下一页发「/祈愿记录五星' + (cur + 1) + '」'
    : '查看全部发「/祈愿记录」'

  const data = {
    mode: 'records',
    title: only5 ? '✨ 五星记录' : '📜 模拟抽卡记录',
    sub: `共 ${list.length} 条 · 第 ${cur}/${totalPage} 页`,
    right: '',
    hint,
    list: slice.map((item) => ({
      time: shortTime(item.t),
      stars: item.rank === 5 ? '★★★★★' : '★★★★',
      starCls: item.rank === 5 ? 'r5' : 'r4',
      name: item.name,
      up: !!item.up,
      pool: POOLS[item.pool]?.short || item.pool,
      pity: only5 ? Number(item.pity) || '' : ''
    }))
  }

  const lines = only5
    ? [`✨ 五星记录 · 共 ${list.length} 个（${cur}/${totalPage} 页）`, SPLIT]
    : [`📜 模拟抽卡记录 · 共 ${list.length} 条（${cur}/${totalPage} 页）`, SPLIT]

  for (const item of slice) {
    const short = POOLS[item.pool]?.short || item.pool
    if (only5) {
      lines.push(`${shortTime(item.t)} ${item.name}${item.up ? ' UP' : ''} · ${item.pity} 抽 · ${short}`)
    } else {
      const star = item.rank === 5 ? '★★★★★' : '★★★★'
      lines.push(`${shortTime(item.t)} ${star} ${item.name}${item.up ? ' UP' : ''}`)
    }
  }

  lines.push(SPLIT)
  lines.push(hint)
  await replyCard(e, {
    template: TPL_RECORD,
    name: 'gw-record',
    data: (_, hasButtons) => hasButtons ? { ...data, hint: '' } : data,
    buttons: recordButtons(e.isGroup, only5, cur, totalPage),
    fallback: lines.join('\n')
  })
  return true
}

/** 抽卡统计 */
export async function stat(e) {
  loadConfig()
  const player = getPlayer(e.group_id, e.user_id)
  const stats = statistics(player)

  if (!stats) {
    await replyText(e, '还没有抽卡记录，首次祈愿后即可查看统计。', shortcuts.noStats, '发送「/祈愿帮助」查看玩法。')
    return true
  }

  const { total, star5, miss, rate, avg, missRate, sorted, pools } = stats
  const data = {
    mode: 'stat',
    title: '📊 模拟抽卡统计',
    sub: player.gid === 'private' ? '私聊' : `群 ${player.gid}`,
    right: star5 ? `歪了 ${miss} 次（${missRate}%）` : '还没出过五星',
    hint: '官方综合出金率约 1.6%',
    stats: {
      total,
      star5,
      rate,
      avg,
      has5: sorted.length > 0,
      best: sorted[0],
      worst: sorted[sorted.length - 1]
    },
    pools
  }

  const lines = [
    `📊 模拟抽卡统计 · ${player.gid === 'private' ? '私聊' : `群 ${player.gid}`}`,
    SPLIT,
    `总抽数 ${total}｜五星 ${star5} 个｜出金率 ${rate}%（官方综合 1.6%）`,
    `平均 ${avg} 抽一个五星`,
    star5 ? `其中歪了 ${miss} 次，歪率 ${missRate}%` : '还没出过五星',
    SPLIT
  ]

  for (const p of pools) {
    const luck = p.star5 ? `均 ${p.luck} 抽出金` : '还没出金'
    lines.push(`${p.name}：${p.total} 抽｜${p.star5} 金｜${luck}｜已垫 ${p.p5}`)
  }

  if (sorted.length) {
    lines.push(SPLIT)
    lines.push(`最欧：${sorted[0].name} ${sorted[0].pity} 抽`)
    lines.push(`最非：${sorted[sorted.length - 1].name} ${sorted[sorted.length - 1].pity} 抽`)
  }

  await replyCard(e, {
    template: TPL_RECORD,
    name: 'gw-record',
    data,
    caption: comparison(player, e.isGroup ? groupPlayers(e.group_id) : null),
    buttons: menuButtons('stat', e.isGroup),
    fallback: lines.join('\n')
  })
  return true
}

/** 群内欧皇榜 */
export async function rank(e) {
  loadConfig()
  if (!e.isGroup) {
    await replyText(e, '欧皇榜只能在群里看哦～', shortcuts.privateRank)
    return true
  }

  const ranked = leaderboard(groupPlayers(e.group_id))
  if (!ranked.length) {
    await replyText(e, '本群暂无人上榜，满 20 抽且出过五星即可上榜。', shortcuts.emptyRank, '发送「/祈愿帮助」查看玩法。')
    return true
  }

  const caption = personalRank(ranked, getPlayer(e.group_id, e.user_id))
  const names = new Map()
  try {
    const map = await e.group.getMemberMap()
    for (const [uid, m] of map) names.set(String(m?.user_id ?? uid), m?.card || m?.nickname || String(uid))
  } catch {
    /* 取不到就用 QQ 号 */
  }

  const medals = ['🥇', '🥈', '🥉']
  const rows = ranked.slice(0, 10).map((r, i) => ({
    medal: medals[i] || '',
    no: `${i + 1}.`,
    who: names.get(String(r.uid)) || r.uid,
    avg: r.avg.toFixed(1),
    total: r.total,
    star5: r.star5
  }))

  const data = {
    mode: 'rank',
    title: '🏆 本群欧皇榜',
    sub: '平均出金抽数越少越欧',
    right: `${ranked.length} 人上榜`,
    hint: '满 20 抽且出过五星可上榜',
    ranks: rows
  }

  const lines = ['🏆 本群欧皇榜 · 平均出金抽数越少越欧', SPLIT]
  rows.forEach((r) => {
    lines.push(`${r.medal || r.no} ${r.who}｜${r.avg} 抽/金｜${r.total} 抽 ${r.star5} 金`)
  })
  lines.push(SPLIT)
  lines.push('满 20 抽且出过五星可上榜')
  await replyCard(e, {
    template: TPL_RECORD,
    name: 'gw-record',
    data,
    caption,
    buttons: menuButtons('rank', e.isGroup),
    fallback: lines.join('\n')
  })
  return true
}
