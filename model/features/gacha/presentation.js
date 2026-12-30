import { CONFIG } from '../../config.js'
import { POOLS, rangeText } from '../../wish/banner.js'
import { upNames } from '../../wish/gacha.js'
import { buildCardData, pityText, poolLabel, textResult } from '../../wish/format.js'
import { TPL_WISH } from '../../render.js'
import { recallLater } from '../../send.js'
import { replyCard } from '../../card.js'
import { drawCaption } from './caption.js'
import { drawButtons, shortcuts } from '../buttons.js'
import { log } from '../../log.js'
import { gameUidOf } from '../../wish/uid.js'

export async function sendResult(e, result) {
  const { poolId, banner, count, items } = result
  const state = { ...result.state }
  if (poolId === 'weapon' && !banner.up5Weapon?.some(w => w.name === state.picked)) state.picked = ''
  const caption = drawCaption({ ...result, state }, CONFIG.pityTip)
  const hasGold = items.some(item => item.rank === 5)
  const ctx = {
    head: poolLabel(poolId, banner),
    title: POOLS[poolId]?.label || '',
    drawLabel: count === 1 ? '单抽' : count >= 100 ? '百连' : '十连',
    upText: upNames(poolId, banner),
    rangeText: rangeText(banner),
    pity: CONFIG.pityTip ? pityText(poolId, hasGold && state.g5 ? { ...state, g5: false } : state) : '',
    uid: await gameUidOf(e.user_id),
    hint: ''
  }

  const five = items.filter((i) => i.rank === 5)
  if (five.length) log('mark', `抽卡：${e.user_id} 在${POOLS[poolId]?.short}出了 ${five.map((f) => f.name).join('、')}`)

  const recallSec = five.length ? 0 : CONFIG.recallNoGold

  // QQ 官方机器人一条富媒体消息只能有一个附件。百连用十行卡面，保留全部抽取顺序。
  const longCard = e.singleAttachment && items.length > 10
  const size = longCard ? items.length : 10
  const pages = Math.ceil(items.length / size)
  const receipt = await replyCard(e, {
    template: TPL_WISH,
    name: 'gw-wish',
    pages,
    caption,
    buttons: result.remaining === 0 ? shortcuts.exhausted : drawButtons(poolId, hasGold && e.isGroup),
    fallbackButtons: shortcuts.receipt,
    fallback: textResult(items, ctx),
    data: async (index) => {
      const page = items.slice(index * size, (index + 1) * size)
      const pageCtx = pages > 1 ? { ...ctx, drawLabel: `百连 ${index + 1}/${pages}` } : ctx
      const data = await buildCardData(page, pageCtx)
      if (longCard) {
        data.cssZoom = Math.min(CONFIG.imageScale, 2)
        for (const row of data.rows) row.splash = null
      }
      return data
    }
  })
  recallLater(e, receipt, recallSec)
  return true
}
