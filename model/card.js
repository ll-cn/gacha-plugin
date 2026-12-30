import { needTextOnly } from './config.js'
import { renderTo, renderFailBrief } from './render.js'
import { sendImage, sendImages } from './send.js'
import { log } from './log.js'

// 云崽有些版本只提供返回空串的 segment.button 占位函数。
function nativeKeyboard(rows) {
  if (!rows.length || typeof globalThis.segment?.button !== 'function') return null
  try {
    // 云崽读取 callback，兼容桥还需要 type=2 和 enter 才会直接发送指令。
    const button = globalThis.segment.button(
      ...rows.map((row) =>
        row.map(([text, callback]) => ({ text, callback, action: { type: 2, enter: true, data: callback } }))
      )
    )
    return button && (!Array.isArray(button) || button.length) ? button : null
  } catch (err) {
    log('warn', `云崽无法构造按钮，保留原图：${err.message}`)
    return null
  }
}

// 先完成所有页的渲染再投递。回退只使用已结算的数据，绝不重复执行指令。
export async function replyCard(e, { template, name, data, buttons, fallback, pages = 1 }) {
  if (needTextOnly()) return e.reply(fallback)
  const images = []
  try {
    for (let i = 0; i < pages; i++) {
      const payload = typeof data === 'function' ? await data(i) : data
      const image = await renderTo(template, pages === 1 ? name : name + '-' + (i + 1), payload)
      if (!image || (Buffer.isBuffer(image) && !image.length)) break
      images.push(image)
    }
  } catch (err) {
    log('warn', `卡片生成失败（${name}）：${err.message}`)
  }
  const complete = images.length === pages
  const text = complete ? fallback : fallback + '\n（' + renderFailBrief() + '）'
  if (typeof e.sendCard === 'function') return e.sendCard(complete ? images : [], buttons, text)

  const keyboard = nativeKeyboard(buttons)
  if (!complete) return e.reply(keyboard ? [text, keyboard] : text)
  if (!keyboard) return sendImages(e, images)
  const result = await sendImage(e, [...images, keyboard])
  if (result !== false) return result
  return sendImages(e, images)
}
