import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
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
  assert.equal(replies[0].filter(Buffer.isBuffer).length, 10)
  assert.match(replies[0].at(-1), /五星 10 件 · 四星 0 件 · 五星 UP 10 件/)
  assert.doesNotMatch(replies[0].at(-1), /百连|百次祈愿/)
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
  const e = { user_id: 'u', group_id: 'g', reply: (img) => images.push(...[img].flat().filter(Buffer.isBuffer)) }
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

test('本地立绘失效时单抽回到普通卡面，十连不留下空登场区', {
  skip: !process.env.GACHA_RENDER_TEST
}, async () => {
  const { root, load, save } = sandbox()
  const { renderTemplate } = await load('model/browser.js')
  const { TPL_WISH } = await load('model/render.js')
  save('broken.png', 'invalid')
  const missing = pathToFileURL(join(root, 'missing.png')).href
  const broken = pathToFileURL(join(root, 'broken.png')).href
  const item = { ...cards[0], star: '★★★★★', src: broken, splash: missing }
  for (const count of [1, 10]) {
    const image = await renderTemplate('gw-wish', {
      tplFile: TPL_WISH, cssZoom: 1, total: count, single: count === 1 ? item : null,
      rows: [{ items: Array(count).fill(item), splash: item }]
    })
    const { height } = await sharp(image).metadata()
    assert.ok(height < (count === 1 ? 710 : 600), '不应保留空立绘区域')
  }
})

test('Chrome 兜底截图在 2 倍和 3 倍下完整显示十连，无多余白边', {
  skip: !process.env.GACHA_RENDER_TEST || !process.env.GACHA_CHROME
}, async (t) => {
  const { root, load, save } = sandbox()
  // 只有整页截图再裁白边的路径能暴露容器外的误绘，不能让 Shotium 代替它。
  const dir = 'node_modules/@pixel.js/shotium'
  mkdirSync(join(root, dir), { recursive: true })
  save(dir + '/package.json', { main: 'index.cjs' })
  save(dir + '/index.cjs', "throw new Error('force Chrome fallback')")
  const { renderTemplate } = await load('model/browser.js')
  const { TPL_WISH } = await load('model/render.js')
  const items = cards.slice(0, 10).map((item, i) => ({ ...item, isUp: i === 0, star: '★'.repeat(item.rank) }))
  for (const cssZoom of [2, 3]) {
    const image = await renderTemplate('gw-wish', {
      tplFile: TPL_WISH, cssZoom, poolLabel: '角色池', drawLabel: '十连',
      upText: '测试角色', total: items.length, rows: [{ items }]
    })
    const { width, height } = await sharp(image).metadata()
    t.diagnostic(`Chrome 十连 ${width}×${height}`)
    assert.equal(width, (10 * 120 + 9 * 9 + 2 * 26) * cssZoom, '十张卡片、九处间隔与两侧内边距应完整保留')
    // 用边缘颜色检查留白，不绑定字体、卡片宽度或操作系统。
    for (const [left, top] of [[width - 10, 0], [0, height - 10]]) {
      const pixels = await sharp(image).extract({ left, top, width: 10, height: 10 }).raw().toBuffer()
      assert.ok(pixels.every((channel) => channel < 200), '十连图右侧或底部出现白边')
    }
  }
})

test('无五星默认 30 秒后按回执 ID 撤回，五星保留，卸载清理未触发的定时器', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: true\n')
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
  assert.equal(timer.delay, 30000)
  pending.delete(timer)
  await timer.fn()
  assert.deepEqual(recalled, ['draw-1'])
  await draw(cards[1])
  assert.equal(pending.size, 1)
  lifecycle.onDispose()
  assert.equal(pending.size, 0)
})

test('云崽百连全部拒收仅回退一次文字，回执不明或部分成功不重发', async t => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'textOnly: false\nhundredDraw: true\nrecallNoGold: 0\n')
  const { registerRenderTarget } = await load('model/render.js')
  const { hundred } = await load('model/features/gacha/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  t.after(registerRenderTarget('test', () => Buffer.from('image')))
  for (const mode of ['rejected', 'timeout', 'unknown', 'partial']) {
    let pages = 0
    const texts = []
    const e = {
      msg: '/祈愿百连', user_id: mode, group_id: 'g', isGroup: true,
      reply(payload) {
        if (typeof payload === 'string') return texts.push(payload)
        if (Buffer.isBuffer(payload)) {
          pages++
          return mode === 'partial' && pages === 1
        }
        if (payload.length === 10) {
          if (mode === 'timeout') throw new Error('timeout')
          if (mode === 'unknown') return undefined
        }
        return false
      }
    }
    await hundred(e)
    const player = getPlayer('g', mode)
    assert.equal(player.daily.count, 1)
    assert.equal(player.pools.char1.total, 100)
    assert.equal(pages, ['timeout', 'unknown'].includes(mode) ? 0 : 10)
    assert.equal(texts.length, mode === 'rejected' ? 1 : 0)
    if (texts.length) assert.match(texts[0], /100 连/)
  }
})
