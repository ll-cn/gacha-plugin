import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestApp } from 'alemonjs/testing'
import { ResultCode } from 'alemonjs'
import { sandbox } from './fixture.mjs'

test('ALemonJS 仅采纳群事件中的管理身份，并保留框架识别的主人', async (t) => {
  const app = createTestApp()
  t.after(() => app.dispose())
  const { load } = sandbox()
  const { default: plugin } = await load('lib/index.js')
  app.actions.on('message.delete', () => [{ code: ResultCode.Ok }])
  await app.mount(plugin, undefined, 'gacha-plugin')
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  let id = 0
  async function send(meta, privateChat = false, text = '/祈愿卡池更新') {
    const event = privateChat ? app.events.privateMessage : app.events.groupMessage
    const result = await app.dispatch(event({ text }, { UserId: 'role-' + ++id, MessageId: String(id), ...meta }))
    assert.deepEqual(result.errors, [])
    return result.messages.map((m) => m.text)
  }
  for (const meta of [{ Role: 'owner' }, { Role: 'admin' }, { IsAdmin: true }, { IsMaster: true }]) {
    assert.match((await send(meta))[0], /正在同步/)
  }
  assert.match((await send({ Role: 'member', IsAdmin: true }))[0], /权限/)
  assert.match((await send({ Role: 'admin' }, true))[0], /权限/)
  assert.match((await send({ Role: 'admin' }, false, '#抽卡插件更新'))[0], /主人/)
  assert.match((await send({ IsMaster: true }, false, '/祈愿百连'))[0], /100 连/)
})

test('ALemonJS 整批拒收后逐张补发，部分成功不会重发整批', async (t) => {
  const app = createTestApp()
  t.after(() => app.dispose())
  const { load } = sandbox()
  const { createContext } = await load('lib/event.js')
  const { sendImages } = await load('model/send.js')
  const event = app.events.groupMessage({ text: '/祈愿百连' })
  const success = { code: ResultCode.Ok, data: { id: 'receipt' } }
  const failed = { code: 4000, message: 'rejected' }
  app.actions.on('media.resource.capabilities', () => [{ code: ResultCode.Ok, data: {} }])
  let receipts, attempts
  app.actions.on('message.send', () => (++attempts === 1 ? receipts : [success]))
  for (const [first, expected] of [
    [[failed], 11],
    [[success, failed], 1],
    [[success], 1]
  ]) {
    attempts = 0
    receipts = first
    const result = await app.invoke(event, () =>
      sendImages(
        createContext(event),
        Array.from({ length: 10 }, () => Buffer.from('image'))
      )
    )
    assert.deepEqual(result.errors, [])
    assert.equal(attempts, expected)
  }
})

test('云崽按宿主目录解析基类、图片段和匿名消息，支持多图回退', async (t) => {
  const { root, load, save } = sandbox()
  const { mkdirSync } = await import('node:fs')
  for (const sub of ['plugins', 'puppeteer']) mkdirSync(root + '/../../lib/' + sub, { recursive: true })
  save('../../package.json', { name: 'miao-yunzai', type: 'module', version: '1.0.0' })
  save(
    '../../lib/plugins/plugin.js',
    'export default class Plugin { constructor(options) { Object.assign(this, options) } }'
  )
  save('../../lib/puppeteer/puppeteer.js', 'export default { screenshot: async name => Buffer.from(name) }')
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\n')
  globalThis.segment = { image: (file) => ({ type: 'image', file }) }
  t.after(() => {
    delete globalThis.segment
  })
  const { apps } = await load('index.js')
  const { stopScheduler } = await load('model/wish/banner.js')
  t.after(stopScheduler)
  const { default: Base } = await load('../../lib/plugins/plugin.js')
  for (const Plugin of Object.values(apps)) assert.ok(new Plugin() instanceof Base)
  const messages = []
  await new apps.help().help({
    anonymous: true,
    group: { sendMsg: (img) => messages.push(img) },
    reply: () => assert.fail('不应引用匿名消息')
  })
  assert.equal(messages[0].type, 'image')
  assert.equal(messages[0].file.toString(), 'gacha-help')
  const { sendImages } = await load('model/send.js')
  const sent = []
  await sendImages({ reply: (img) => (Array.isArray(img) ? false : sent.push(img)) }, [messages[0], messages[0]])
  assert.equal(sent.length, 2)
})
