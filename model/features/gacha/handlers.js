import { replyText } from '../../card.js'
import { shortcuts } from '../buttons.js'
import { CONFIG, loadConfig } from '../../config.js'
import { ensureFresh, getPool, POOLS } from '../../wish/banner.js'
import { isWeaponPool } from '../../wish/gacha.js'
import { parseArgs } from '../../wish/format.js'
import { limitReached, settleDraw } from './service.js'
import { sendResult } from './presentation.js'

/** 单抽 */
export async function one(e) {
  return draw(e, 1)
}

/** 十连 */
export async function ten(e) {
  return draw(e, 10)
}

/** 百连（需要在锅巴里打开「允许百连」） */
export async function hundred(e) {
  loadConfig()
  // 开关只管普通群友，机器人主人随时可以百连
  if (!CONFIG.hundredDraw && !e.isMaster) {
    await replyText(e, '/祈愿百连 还没开启。', shortcuts.start)
    return true
  }
  return draw(e, 100)
}

/**
 * 抽卡主流程：校验限次 → 抽 → 落库 → 出图。
 * 触发词命中后再从消息里解析池子（武器 / 常驻 / 池2），没写就默认角色池。
 */
export async function draw(e, count) {
  loadConfig()
  const { rest, poolId } = parseArgs(e.msg)

  if (isWeaponPool(poolId) && rest.includes('定轨')) {
    await replyText(e, '想定轨请发送「/祈愿定轨」选择当期武器。', shortcuts.choose)
    return true
  }

  // 每日次数只限制普通群友，机器人主人不限（单抽 / 十连 / 百连都一样）
  const limit = e.isMaster ? 0 : CONFIG.dailyLimit
  const limitMessage = `今天的 ${limit} 次抽卡机会用完啦，明天再来～`
  if (limitReached(e.group_id, e.user_id, limit)) {
    await replyText(e, limitMessage, shortcuts.exhausted)
    return true
  }

  await ensureFresh()
  const banner = getPool(poolId)

  if (!banner || (!banner.up5?.length && !banner.up5Weapon?.length && poolId !== 'standard')) {
    await replyText(e,
      [
        `当前没有可用的${POOLS[poolId]?.short || '卡池'}数据。`,
        '可能卡池公告还没拉到，稍后再试；',
        '也可以让主人发「/祈愿卡池更新」手动刷新。'
      ].join('\n'), shortcuts.unavailable
    )
    return true
  }

  const result = settleDraw({
    groupId: e.group_id,
    userId: e.user_id,
    poolId,
    banner,
    count,
    limit
  })
  if (!result) {
    await replyText(e, limitMessage, shortcuts.exhausted)
    return true
  }
  return sendResult(e, { poolId, banner, count, ...result })
}
