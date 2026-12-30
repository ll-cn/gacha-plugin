import { CONFIG, needTextOnly } from './config.js'
import { renderTo, renderFailBrief } from './render.js'
import { sendImage, sendImages } from './send.js'
import { limitReached } from './features/gacha/service.js'
import { availableButtons } from './features/buttons.js'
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

function actions(e, rows) {
  let exhausted = false
  if (!e.isMaster && e.user_id && rows.flat().some(([, cmd]) => /^\/祈愿(?:单抽|十连|百连)/.test(cmd))) {
    try {
      exhausted = limitReached(e.group_id, e.user_id, CONFIG.dailyLimit)
    } catch (err) {
      log('warn', '无法读取今日次数，隐藏抽卡按钮：' + err.message)
      exhausted = true
    }
  }
  return availableButtons(rows, e.isGroup, exhausted)
}

export async function replyText(e, text, buttons, instructions = '') {
  const plain = instructions.includes('\n') ? text + '\n' + instructions : text + instructions
  if (needTextOnly() || !buttons?.length) return e.reply(plain)
  const rows = actions(e, buttons)
  if (e.sendCard) return e.sendCard([], rows, e.supportsButtons === false ? plain : text)
  const keyboard = nativeKeyboard(rows)
  if (!keyboard) return e.reply(plain)
  const result = await e.reply([text, keyboard])
  return result === false ? e.reply(plain) : result
}

// 先完成所有页的渲染再投递。回退只使用已结算的数据，绝不重复执行指令。
export async function replyCard(e, {
  template, name, data, buttons, fallback, caption = '', noButtonCaption = caption, fallbackButtons = buttons, pages = 1
}) {
  const plain = [fallback, caption].filter(Boolean).join('\n')
  if (needTextOnly()) return e.reply(plain)
  const rows = actions(e, buttons)
  const keyboard = e.sendCard ? null : nativeKeyboard(rows)
  const hasButtons = Boolean(keyboard || (e.sendCard && e.supportsButtons !== false))
  if (!hasButtons) caption = noButtonCaption
  const images = []
  let lastPayload
  try {
    for (let i = 0; i < pages; i++) {
      const payload = typeof data === 'function' ? await data(i, hasButtons) : data
      const image = await renderTo(template, pages === 1 ? name : name + '-' + (i + 1), payload)
      if (!image || (Buffer.isBuffer(image) && !image.length)) break
      images.push(image)
      lastPayload = payload
    }
  } catch (err) {
    log('warn', '卡片生成失败（' + name + '）：' + err.message)
  }
  if (images.length !== pages) {
    return replyText(e, plain + '\n（' + renderFailBrief() + '）', fallbackButtons)
  }
  // 只有平台明确拒收图文组合时，才用同一份数据把补充信息放入末页。
  const withCaption = async () => {
    try {
      return await renderTo(template, name + '-caption', { ...lastPayload, bubbleHint: caption })
    } catch (err) {
      log('warn', '生成带说明的卡片失败：' + err.message)
      return null
    }
  }
  if (e.sendCard) return e.sendCard(images, rows, plain, caption, actions(e, fallbackButtons), withCaption)
  const content = caption ? [...images, '\n' + caption] : images
  if (keyboard) {
    const result = await sendImage(e, [...content, keyboard])
    if (result !== false) return result
  }
  if (caption) {
    if (!keyboard) {
      const sent = await sendImage(e, content)
      if (sent !== false) return sent
    }
    const last = await withCaption()
    if (last) {
      images[images.length - 1] = last
      if (keyboard) {
        const retry = await sendImage(e, [...images, keyboard])
        if (retry !== false) return retry
      }
    }
    if (keyboard && !last) {
      const result = await sendImage(e, content)
      if (result !== false) return result
    }
  }
  const sent = await sendImages(e, images)
  return sent === false ? replyText(e, plain, fallbackButtons) : sent
}
