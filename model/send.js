import { log } from './log.js'

/** 是否群内匿名消息（匿名发言时图片只能内嵌 base64，超过协议端单包上限就发不出去） */
export function isAnonymous(e) {
  if (!e) return false
  if (e.anonymous) return true
  if (e.sub_type === 'anonymous') return true
  return String(e.user_id ?? '') === '80000000'
}

/**
 * 发图片。
 * 匿名消息走 e.reply 会带上原消息作为引用源、可能继承匿名身份，
 * 这里对匿名消息改为直接调群对象发（不带引用源），让图片走正常上传通道；失败再回退 e.reply。
 */
export async function sendImage(e, img) {
  if (img && isAnonymous(e) && typeof e?.group?.sendMsg === 'function') {
    try {
      const res = await e.group.sendMsg(img)
      if (res) return res
      log('warn', '匿名消息直接发图未成功，回退 e.reply')
    } catch (err) {
      log('warn', `匿名消息直接发图异常：${err?.message ?? err}`)
    }
  }
  return e.reply(img)
}

/**
 * 发多张图（百连按每十连一张图发）。
 * 先试一条消息带多张图；整体失败再逐张发，避免丢图。
 */
export async function sendImages(e, imgs) {
  const list = (Array.isArray(imgs) ? imgs : [imgs]).filter(Boolean)
  if (!list.length) return null
  if (list.length === 1) return sendImage(e, list[0])

  try {
    const res = await sendImage(e, list)
    // 部分宿主发送成功后不返回回执。只有明确返回 false 才拆开发。
    if (res !== false) return res
  } catch (err) {
    if (['ETIMEDOUT', 'ECONNRESET'].includes(err?.code) || /timeout|timed out|超时/i.test(err?.message)) {
      log('warn', '多图发送结果未知，避免重复投递：' + err.message)
      return null
    }
    log('warn', `一条消息发多图失败，改为逐张发：${err?.message ?? err}`)
  }

  const receipts = []
  for (const img of list) receipts.push(await sendImage(e, img))
  return receipts.every(receipt => receipt === false) ? false : receipts
}

/** 从 sendMsg / e.reply 的返回值里取消息 id（不同适配器结构不一样） */
export function msgIdOf(res) {
  if (!res) return null
  if (Array.isArray(res)) return msgIdOf(res[0])
  if (typeof res === 'number' || typeof res === 'string') return res
  return res.message_id ?? res.msg_id ?? res.data?.message_id ?? null
}

const pendingRecalls = new Set()

export function cancelRecalls() {
  for (const timer of pendingRecalls) clearTimeout(timer)
  pendingRecalls.clear()
}

/**
 * 延迟撤回刚发出去的消息（撤回失败只记日志，不影响抽卡结果已落库）
 * @returns 是否真的安排了撤回
 */
export function recallLater(e, res, seconds) {
  if (Array.isArray(res)) {
    const ids = new Set(res.flat().map(msgIdOf).filter(Boolean))
    for (const id of ids) recallLater(e, id, seconds)
    return ids.size > 0 && seconds > 0
  }
  const sec = Number(seconds)
  const id = msgIdOf(res)
  if (!id || !(sec > 0)) return false

  const timer = setTimeout(async () => {
    pendingRecalls.delete(timer)
    try {
      const target = e?.group?.recallMsg ? e.group : e?.friend
      if (!target?.recallMsg) return
      if (await target.recallMsg(id) === false) {
        log('warn', '平台拒绝撤回抽卡结果')
        return
      }
      log('mark', `没出金，已撤回抽卡结果（${sec} 秒）`)
    } catch (err) {
      log('warn', `撤回抽卡结果失败（多半是机器人不是管理员）：${err?.message ?? err}`)
    }
  }, sec * 1000)
  pendingRecalls.add(timer)
  timer?.unref?.()
  return true
}
