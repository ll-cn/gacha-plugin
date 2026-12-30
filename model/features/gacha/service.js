import { POOL_INIT, rollMany } from '../../wish/gacha.js'
import { dailyUsage, flush, getPlayer, poolState, pushRecord, pushStar5, touch } from '../../wish/store.js'
import { today } from '../../wish/format.js'

export function limitReached(groupId, userId, limit) {
  if (!limit || limit <= 0) return false
  const daily = dailyUsage(groupId, userId)
  return daily?.date === today() && daily.count >= limit
}

// 刷新卡池可能挂起，恢复后在同一个同步步骤中复核限次、结算和写盘。
export function settleDraw({ groupId, userId, poolId, banner, count, limit }) {
  if (limitReached(groupId, userId, limit)) return null
  const player = getPlayer(groupId, userId)
  const day = today()
  if (player.daily.date !== day) player.daily = { date: day, count: 0 }
  player.daily.count += 1

  const state = poolState(player, poolId, POOL_INIT[poolId])
  const previousFate = Number(state.fate) || 0
  const items = rollMany(poolId, banner, state, count)

  const now = Date.now()
  for (const item of items) {
    pushRecord(player, {
      t: now,
      pool: poolId,
      rank: item.rank,
      name: item.name,
      up: !!item.isUp,
      pity: item.pity
    })
    if (item.rank === 5) {
      pushStar5(player, {
        t: now,
        pool: poolId,
        name: item.name,
        up: !!item.isUp,
        pity: item.pity,
        banner: banner.name || ''
      })
    }
  }
  touch()
  flush()

  return { items, state: { ...state }, previousFate, remaining: limit > 0 ? limit - player.daily.count : null }
}
