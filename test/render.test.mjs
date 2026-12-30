import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox, banners } from './fixture.mjs'
import sharp from 'sharp'

const cards = Array.from({ length: 100 }, (_, i) => ({
  name: '测试角色',
  rank: i % 10 === 0 ? 5 : 3,
  pity: 42,
  isUp: true
}))

test('百连分十张图，任一页渲染失败时仅回退一次完整文字', async () => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\n')
  const { sendResult } = await load('model/features/gacha/presentation.js')
  const { registerRenderTarget } = await load('model/render.js')
  const replies = []
  const e = { user_id: 'u', reply: (msg) => replies.push(msg) }
  const result = { poolId: 'char1', banner: banners.char1, count: 100, items: cards, state: {} }
  const labels = []
  const remove = registerRenderTarget('fixture', (_, data) => {
    labels.push(data.drawLabel)
    return Buffer.from('image')
  })
  await sendResult(e, result)
  assert.equal(replies.length, 1)
  assert.equal(replies[0].length, 10)
  assert.deepEqual(
    labels,
    Array.from({ length: 10 }, (_, i) => `百连 ${i + 1}/10`)
  )
  remove()
  registerRenderTarget('failure', (_, data) => (data.drawLabel === '百连 3/10' ? null : Buffer.from('image')))
  await sendResult(e, result)
  assert.equal(replies.length, 2)
  assert.match(replies[1], /三星 90 件/)
})

test('真实渲染抽卡、卡池、记录和帮助模板', { skip: !process.env.GACHA_RENDER_TEST }, async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\nimageScale: 1\n')
  const { registerRenderTarget } = await load('model/render.js')
  const { renderTemplate } = await load('model/browser.js')
  const { sendResult } = await load('model/features/gacha/presentation.js')
  const { banner } = await load('model/features/pool/handlers.js')
  const { help } = await load('model/features/help/handlers.js')
  const { stat } = await load('model/features/record/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  getPlayer('g', 'u').pools.char1 = { total: 22, star5: 1 }
  const images = []
  const e = { user_id: 'u', group_id: 'g', reply: (img) => images.push(img) }
  t.after(registerRenderTarget('local', renderTemplate))
  // 固定时间让两次首图同时命中相同模板和毫秒，验证临时文件隔离。
  const now = Date.now()
  const clock = t.mock.method(Date, 'now', () => now)
  await Promise.all(
    [1, 10].map((count) =>
      sendResult(e, {
        poolId: 'char1',
        banner: banners.char1,
        count,
        items: cards.slice(0, count),
        state: {}
      })
    )
  )
  clock.mock.restore()
  const widths = await Promise.all(images.map(async (img) => (await sharp(img).metadata()).width))
  assert.notEqual(widths[0], widths[1])
  await banner(e)
  await stat(e)
  await help(e)
  assert.equal(images.length, 5)
  for (const img of images) {
    assert.ok(Buffer.isBuffer(img), String(typeof img))
    const { format, width, height } = await sharp(img).metadata()
    t.diagnostic(`${format} ${width}×${height}`)
    assert.equal(format, 'jpeg')
    assert.ok(width > 200 && height > 100)
  }
})

test('无五星按回执 ID 延时撤回，五星保留，卸载清理未触发的定时器', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: true\nrecallNoGold: 8\n')
  const { sendResult } = await load('model/features/gacha/presentation.js')
  const { lifecycle } = await load('lib/app/lifecycle.js')
  const pending = new Set()
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    const timer = { fn, delay }
    pending.add(timer)
    return timer
  })
  t.mock.method(globalThis, 'clearTimeout', (timer) => pending.delete(timer))
  const recalled = []
  const e = { user_id: 'u', group: { recallMsg: (id) => recalled.push(id) }, reply: () => ({ message_id: 'draw-1' }) }
  const draw = (item) => sendResult(e, { poolId: 'char1', banner: banners.char1, items: [item], count: 1, state: {} })
  await draw(cards[0])
  assert.equal(pending.size, 0)
  await draw(cards[1])
  assert.equal(pending.size, 1)
  const [timer] = pending
  assert.equal(timer.delay, 8000)
  pending.delete(timer)
  await timer.fn()
  assert.deepEqual(recalled, ['draw-1'])
  await draw(cards[1])
  assert.equal(pending.size, 1)
  lifecycle.onDispose()
  assert.equal(pending.size, 0)
})
