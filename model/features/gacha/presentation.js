import { CONFIG, needTextOnly } from '../../config.js'
import { POOLS, rangeText } from '../../wish/banner.js'
import { upNames } from '../../wish/gacha.js'
import { buildCardData, pityText, poolLabel, textResult } from '../../wish/format.js'
import { TPL_WISH, renderFailBrief, renderTo } from '../../render.js'
import { sendImages, recallLater } from '../../send.js'
import { log } from '../../log.js'
import { gameUidOf } from '../../wish/uid.js'

export async function sendResult(e, { poolId, banner, count, items, state }) {
  const ctx = {
    head: poolLabel(poolId, banner),
    title: POOLS[poolId]?.label || '',
    drawLabel: count === 1 ? '单抽' : count >= 100 ? '百连' : '十连',
    upText: upNames(poolId, banner),
    rangeText: rangeText(banner),
    pity: CONFIG.pityTip ? pityText(poolId, state) : '',
    uid: await gameUidOf(e.user_id),
    hint: ''
  }

  const five = items.filter((i) => i.rank === 5)
  if (five.length) log('mark', `抽卡：${e.user_id} 在${POOLS[poolId]?.short}出了 ${five.map((f) => f.name).join('、')}`)

  const recallSec = five.length ? 0 : CONFIG.recallNoGold

  if (needTextOnly(e)) {
    recallLater(e, await e.reply(textResult(items, ctx)), recallSec)
    return true
  }

  // 百连按每个十连单独出图，跟十连一样一张一条
  const pages = []
  const size = 10
  const pageCount = Math.ceil(items.length / size)
  for (let i = 0; i < items.length; i += size) {
    const part = items.slice(i, i + size)
    const pageCtx = pageCount > 1 ? { ...ctx, drawLabel: `百连 ${i / size + 1}/${pageCount}` } : ctx
    const one = await renderTo(TPL_WISH, `gw-wish-${i / size + 1}`, await buildCardData(part, pageCtx))
    if (!one) {
      pages.length = 0
      break
    }
    pages.push(one)
  }

  if (pages.length) {
    recallLater(e, await sendImages(e, pages), recallSec)
    return true
  }
  recallLater(e, await e.reply(`${textResult(items, ctx)}\n（${renderFailBrief()}）`), recallSec)
  return true
}
