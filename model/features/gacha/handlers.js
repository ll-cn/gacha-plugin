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
    await e.reply('#抽卡百连 还没开启。')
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
  const word =
    String(e.msg || '')
      .replace(/^[#＃]?/, '')
      .match(/^(抽卡百连|百连|抽卡|十连|单抽|抽一次|来一发|来十连)/)?.[1] || ''
  const { rest, poolId } = parseArgs(e.msg, word)

  // 每日次数只限制普通群友，机器人主人不限（单抽 / 十连 / 百连都一样）
  const limit = e.isMaster ? 0 : CONFIG.dailyLimit
  const limitMessage = `今天的 ${limit} 次抽卡机会用完啦，明天再来～`
  if (limitReached(e.group_id, e.user_id, limit)) {
    await e.reply(limitMessage)
    return true
  }

  if (isWeaponPool(poolId) && /定轨/.test(rest)) {
    await e.reply('想定轨请直接发「#定轨苍耀」这种写法，武器名写全就行')
    return true
  }

  await ensureFresh()
  const banner = getPool(poolId)

  if (!banner || (!banner.up5?.length && !banner.up5Weapon?.length && poolId !== 'standard')) {
    await e.reply(
      [
        `当前没有可用的${POOLS[poolId]?.short || '卡池'}数据。`,
        '可能卡池公告还没拉到，稍后再试；',
        '也可以让主人发「#卡池更新」手动刷新。'
      ].join('\n')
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
    await e.reply(limitMessage)
    return true
  }
  return sendResult(e, { poolId, banner, count, ...result })
}
