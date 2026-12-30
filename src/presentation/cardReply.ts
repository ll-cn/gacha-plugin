import { Format, ResultCode, type Events, type useMessage } from 'alemonjs'

type Rows = [string, string][][]
type Message = ReturnType<typeof useMessage>[0]
type Event = Events['message.create' | 'private.message.create']

function withButtons(format: Format, rows: Rows) {
  if (!rows.length || typeof Format.createButtonGroup !== 'function') return format
  const group = Format.createButtonGroup()
  rows.forEach((row, index) => {
    group.addRow()
    for (const [label, command] of row) {
      group.addButton(label, command, {
        type: 'command',
        autoEnter: true,
        style: index === 0 ? 'blue' : 'gray',
        rawData: {}
      })
    }
  })
  return format.addButtonGroup(group)
}

export async function sendCard(
  event: Event,
  message: Message,
  images: Buffer[],
  rows: Rows,
  fallback: string,
  caption = '',
  fallbackRows: Rows = rows,
  withCaption?: () => Promise<Buffer | null>
): ReturnType<Message['send']> {
  const send = (format: Format) => message.send({ format, replyId: event.MessageId })
  const picture = (body = caption) => {
    const format = Format.create()
    for (const image of images) format.addImage(image)
    if (body) format.addText(body)
    return format
  }
  // 仅确认未投递时允许重试。超时、部分成功和未知回执均保留原结果。
  const rejected = (receipts: Awaited<ReturnType<typeof send>>) => {
    if (!receipts?.length) return false
    return receipts.every(
      (item) =>
        item &&
        item.code !== ResultCode.Ok &&
        (item.media?.stage === 'prepare' ||
          (item.media && 'rejectedBeforeDelivery' in item.media && item.media.rejectedBeforeDelivery === true) ||
          item.message === '媒体上传失败')
    )
  }
  const commands = rows
    .flat()
    .map(([, command]) => command)
    .join('\n')
  if (images.length) {
    const results = await send(withButtons(picture(), rows))
    if (!rejected(results)) return results
    if (images.length > 1) {
      // 多图不受支持时仅在最后一页附上操作，避免逐页重复键盘和全文回退。
      const receipts = []
      for (const image of images.slice(0, -1)) {
        const page = await send(Format.create().addImage(image))
        if (rejected(page)) return [...receipts, ...await sendCard(event, message, [], fallbackRows, fallback)]
        receipts.push(...page)
      }
      const last = await sendCard(event, message, images.slice(-1), rows, fallback, caption, fallbackRows, withCaption)
      return [...receipts, ...last]
    }
    if (
      results.some((item) =>
        ['MESSAGE_COMBINATION_UNSUPPORTED', 'MEDIA_QUOTA_EXCEEDED', 'MEDIA_USAGE_UNSUPPORTED'].includes(
          item.media?.reason ?? ''
        )
      )
    ) {
      if (caption && results.some(item => item.media?.reason === 'MESSAGE_COMBINATION_UNSUPPORTED')) {
        const last = await withCaption?.()
        if (last?.length) {
          const keyed = await send(withButtons(Format.create().addImage(last), rows))
          if (!rejected(keyed)) return keyed
        }
      }
      const plain = await send(picture().addText('\n' + commands))
      if (!rejected(plain)) return plain
    }
  }
  const text = await send(withButtons(Format.create().addText(fallback), fallbackRows))
  if (!rejected(text)) return text
  const shortcuts = fallbackRows.flat().map(([, cmd]) => cmd).filter(cmd => !fallback.includes(cmd))
  return send(Format.create().addText([fallback, ...shortcuts].join('\n')))
}
