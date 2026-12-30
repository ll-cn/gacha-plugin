import { type Events, Format, ResultCode, useMessage, isMaster } from 'alemonjs'
import { sendCard } from './presentation/cardReply'
import { log } from '../model/log.js'

/** 从 message.send 的返回值里挖出消息 id（各平台结构不同） */
function pickId(res: unknown) {
  const arr = Array.isArray(res) ? res : [res]
  for (const item of arr) {
    if (!item) continue
    const id =
      item.message_id ??
      item.MessageId ??
      item.msg_id ??
      item.data?.message_id ??
      item.data?.MessageId ??
      item.data?.id ??
      null
    if (id) return String(id)
  }
  return null
}

/**
 * 把 alemon 事件包装成云崽插件认识的 e 对象。
 * 这里统一处理宿主消息格式、群聊和私聊能力。
 */
export function createContext(event: Events['message.create' | 'private.message.create']) {
  const [message] = useMessage(event)

  const sendRaw = async (payload: unknown) => {
    const format = Format.create()
    const list = Array.isArray(payload) ? payload : [payload]
    for (const one of list) {
      if (Buffer.isBuffer(one) || one instanceof Uint8Array) {
        format.addImage(Buffer.isBuffer(one) ? one : Buffer.from(one))
      } else if (one && typeof one === 'object' && one.type === 'image') {
        format.addImage(one.file)
      } else if (typeof one === 'string') {
        format.addText(one.trim() || ' ')
      }
    }
    const res = await message.send({ format })
    // 仅在整批明确被拒时触发逐张回退，避免部分送达时重复发送。
    if (
      list.length > 1 &&
      Array.isArray(res) &&
      res.length &&
      res.every((item) => typeof item?.code === 'number' && item.code !== ResultCode.Ok)
    ) {
      return false
    }
    return { message_id: pickId(res) }
  }

  const isGroup = !event.IsPrivate

  const role = isGroup
    ? (event.Role ?? ('IsAdmin' in event && event.IsAdmin === true ? 'admin' : undefined))
    : undefined

  const e = {
    msg: String(event.MessageText ?? '').trim(),
    user_id: String(event.UserId ?? ''),
    group_id: String(event.ChannelId ?? ''),
    isGroup,
    supportsForward: false,
    isMaster: event.IsMaster === true || Boolean(isMaster?.(String(event.UserId ?? ''), event.Platform)),
    sender: { role, user_id: String(event.UserId ?? ''), nickname: String(event.UserName ?? '') },
    singleAttachment: event.Platform === 'qq-bot',
    supportsButtons: typeof Format.createButtonGroup === 'function',
    sendCard: async (
      images: Buffer[], rows: [string, string][][], fallback: string, caption = '', fallbackRows = rows,
      withCaption?: () => Promise<Buffer | null>
    ) => {
      const receipts = await sendCard(event, message, images, rows, fallback, caption, fallbackRows, withCaption)
      const ids = receipts.map(pickId).filter(Boolean)
      return ids.length > 1 ? ids.map(message_id => ({ message_id })) : { message_id: ids[0] }
    },
    reply: sendRaw
  }

  const recallMsg = async (id: string) => {
    if (!id) return false
    const res = await message.delete({ messageId: String(id) })
    const one = Array.isArray(res) ? res[0] : res
    return one?.code === ResultCode.Ok || String(one?.code) === 'Ok'
  }
  if (isGroup) {
    return {
      ...e,
      group: {
        group_id: e.group_id,
        sendMsg: sendRaw,
        recallMsg,
        // alemon 没有群成员列表接口，欧皇榜只能显示 QQ 号
        getMemberMap: async () => new Map()
      }
    }
  }
  return { ...e, friend: { user_id: e.user_id, sendMsg: sendRaw, recallMsg } }
}

export { log }
