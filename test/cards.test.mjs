import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createTestApp } from 'alemonjs/testing'
import { ResultCode, createResult } from 'alemonjs'
import sharp from 'sharp'
import { sandbox, banners } from './fixture.mjs'

test('按钮均能命中本插件，保留抽卡池子、记录筛选和页码，私聊没有排行', async () => {
  const { load } = sandbox()
  const { drawButtons, recordButtons, menuButtons, bannerButtons, shortcuts, weaponButtons } = await load('model/features/buttons.js')
  const rules = Object.values(await load('model/commands.js')).flatMap((p) => p.rule)
  const layouts = [
    bannerButtons(Object.values(banners)), ...Object.values(shortcuts),
    weaponButtons(['护摩之杖', '若水']), drawButtons('char1', true)
  ]
  for (const [id, suffix] of Object.entries({ char1: '', char2: '池2', weapon: '武器', standard: '常驻' })) {
    const rows = drawButtons(id)
    assert.deepEqual(
      rows[0].slice(0, 2).map((b) => b[1]),
      ['/祈愿单抽' + suffix, '/祈愿十连' + suffix]
    )
    layouts.push(rows)
  }
  for (const group of [true, false]) {
    for (const mode of ['help', 'stat', 'rank']) {
      if (mode === 'rank' && !group) continue
      const rows = menuButtons(mode, group)
      if (!group) assert.ok(!rows.flat().some((b) => b[1] === '/祈愿欧皇榜'))
      layouts.push(rows)
    }
    for (const only5 of [true, false])
      for (const page of [1, 2, 3]) {
        const rows = recordButtons(group, only5, page, 3)
        const commands = rows.flat().map((b) => b[1])
        const prefix = only5 ? '/祈愿记录五星' : '/祈愿记录'
        assert.equal(commands.includes(prefix + (page - 1)), page > 1)
        assert.equal(commands.includes(prefix + (page + 1)), page < 3)
        assert.equal(commands.includes('/祈愿欧皇榜'), group)
        layouts.push(rows)
      }
  }
  for (const rows of layouts) {
    const commands = rows.flat().map((b) => b[1])
    assert.ok(commands.every((cmd) => cmd.startsWith('/祈愿')))
    assert.equal(new Set(commands).size, commands.length)
    assert.ok(rows.length <= 5)
    for (const row of rows) {
      assert.ok(row.length > 0 && row.length <= 5)
      assert.ok(row.map((b) => b[0]).join('').length <= 8)
      for (const [, cmd] of row) assert.equal(rules.filter((r) => r.reg.test(cmd)).length, 1, cmd)
    }
  }
})

test('云崽在一条消息中发送图片段和多行按钮，空实现仍发原图', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\n')
  const { registerRenderTarget } = await load('model/render.js')
  const { help } = await load('model/features/help/handlers.js')
  const img = { type: 'image', file: 'test' }
  t.after(registerRenderTarget('test', () => img))
  const replies = []
  const event = { isGroup: true, reply: (value) => replies.push(value) }
  globalThis.segment = { button: (...rows) => ({ type: 'button', rows }) }
  t.after(() => {
    delete globalThis.segment
  })
  await help(event)
  assert.equal(replies.length, 1)
  const [image, keyboard] = replies[0]
  assert.equal(image, img)
  assert.equal(keyboard.rows.length, 2)
  assert.deepEqual(keyboard.rows[0][1], {
    text: '十连',
    callback: '/祈愿十连',
    action: { type: 2, enter: true, data: '/祈愿十连' }
  })
  globalThis.segment.button = () => ''
  await help(event)
  assert.equal(replies[1], img)
})

test('ALemonJS 明确拒绝组合时原图附指令，超时或未知状态不重发', async () => {
  const { load } = sandbox()
  const { sendCard } = await load('lib/presentation/cardReply.js')
  const rejected = { code: ResultCode.Fail, media: { stage: 'prepare', reason: 'MESSAGE_COMBINATION_UNSUPPORTED' } }
  for (const [first, expected] of [
    [[rejected], 2],
    [[{ code: ResultCode.Fail, message: 'timeout' }], 1],
    [[], 1],
    [[{ code: ResultCode.Ok }, rejected], 1]
  ]) {
    const calls = []
    const message = {
      send: async (payload) => {
        calls.push(payload)
        return calls.length === 1 ? first : [{ code: ResultCode.Ok }]
      }
    }
    await sendCard({ MessageId: 'm' }, message, [Buffer.from('fixture')], [[['记录', '/祈愿记录']]], '备用')
    assert.equal(calls.length, expected)
    assert.equal(calls[0].replyId, 'm')
    if (expected === 2) {
      const nodes = calls[1].format.value
      assert.match(JSON.stringify(nodes), /\/祈愿记录/)
      assert.doesNotMatch(JSON.stringify(nodes), /BT.group/)
    }
  }
})

// 使用已安装的 QQ 官方机器人适配器，只替换网络上传和最终发消息两个接口。
const adapter = process.env.GACHA_QQ_ADAPTER
test('QQ 群聊和私聊真实出图、原生键盘、同一回复 ID', { skip: !adapter }, async (t) => {
  const config = process.env.CFG_PATH
  const entry = pathToFileURL(resolve(adapter, 'lib/sends.js'))
  const { root, load, save } = sandbox()
  // QQ 适配器的默认配置和文件监听也放进隔离宿主。
  process.env.CFG_PATH = join(root, 'alemon.config.yaml')
  t.after(() => {
    if (config === undefined) delete process.env.CFG_PATH
    else process.env.CFG_PATH = config
  })
  const { getConfig } = await import(pathToFileURL(createRequire(entry).resolve('alemonjs')))
  const { GROUP_AT_MESSAGE_CREATE, C2C_MESSAGE_CREATE } = await import(entry)
  const app = createTestApp({ timeoutMs: 30000, config: { processor: { repeated_user_time: 0 } } })
  t.after(async () => {
    await app.dispose()
    getConfig().dispose()
  })
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\nimageScale: 2\nrecallNoGold: 0\n')
  const { default: plugin } = await load('lib/index.js')
  const { getPlayer } = await load('model/wish/store.js')
  const requests = [],
    uploads = []
  const upload = async (_, payload) => {
    const buf = Buffer.from(payload.file_data, 'base64')
    const { width, height, format } = await sharp(buf).metadata()
    assert.equal(format, 'jpeg')
    uploads.push([width, height])
    return { file_info: 'uploaded' }
  }
  const post = async (_, body) => {
    requests.push(body)
    return { id: 'ok' }
  }
  const client = {
    postRichMediaByGroup: upload,
    postRichMediaByUser: upload,
    groupOpenMessages: post,
    usersOpenMessages: post
  }
  app.actions.on('media.resource.capabilities', () => [
    createResult(ResultCode.Ok, 'local', {
      usages: { message: { available: true, upload: true, scope: 'conversation' } }
    })
  ])
  app.actions.on('message.send', ({ payload }) => {
    const { format, replyId } = payload.params
    const { event } = payload
    assert.equal(replyId, event.MessageId)
    return (event.IsPrivate ? C2C_MESSAGE_CREATE : GROUP_AT_MESSAGE_CREATE)(client, event, format, { replyId })
  })
  await app.mount(plugin, undefined, 'gacha-plugin')
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  let id = 0
  for (const privateChat of [false, true]) {
    for (const text of [
      '/祈愿单抽池2',
      '/祈愿十连',
      '/祈愿百连',
      '/祈愿卡池',
      '/祈愿定轨',
      '/祈愿记录五星2',
      '/祈愿统计',
      '/祈愿帮助',
      ...(privateChat ? [] : ['/祈愿欧皇榜'])
    ]) {
      const user = 'u' + ++id
      const player = getPlayer(privateChat ? '' : 'g', user)
      player.pools.char1 = { total: 45, star5: 1 }
      player.stars5 = Array.from({ length: 43 }, (_, n) => ({
        name: '测试' + n,
        t: Date.now(),
        pity: n + 1,
        pool: 'char1',
        rank: 5
      }))
      async function send(command, expectText = false) {
        const event = (privateChat ? app.events.privateMessage : app.events.groupMessage)(
          { platform: 'qq-bot', text: command, userId: user, groupId: 'g', botId: 'local', messageId: 'm' + ++id },
          { IsMaster: true }
        )
        const result = await app.dispatch(event)
        assert.deepEqual(result.errors, [])
        assert.equal(requests.length, 1, command)
        const body = requests.pop()
        if (expectText) {
          assert.equal(uploads.length, 0)
          const content = body.content || body.markdown?.content
          assert.ok(content?.trim(), '文字按钮消息缺正文')
          assert.equal(body.msg_id, event.MessageId)
          const actions = body.keyboard.content.rows.flatMap(r => r.buttons.map(b => b.action))
          assert.ok(actions.every(a => a.type === 2 && a.enter && a.data.startsWith('/祈愿')))
          return { content, commands: actions.map(a => a.data) }
        }
        assert.equal(uploads.length, 1, command)
        assert.equal(body.msg_type, 7)
        if (/^\/祈愿(单抽|十连|百连|定轨|欧皇榜)/.test(command)) {
          assert.ok(body.content?.trim(), '图片缺少气泡正文 ' + command)
          assert.doesNotMatch(body.content, /已垫|定轨值 0|角色池 ·/)
        }
        if (command === '/祈愿百连') assert.match(body.content, /五星.*四星/)
        if (command === '/祈愿定轨') assert.match(body.content, /请选择/)
        if (/卡池|帮助|记录/.test(command)) assert.ok(!body.content?.trim())
        assert.equal(body.media.file_info, 'uploaded')
        assert.equal(body.msg_id, event.MessageId)
        const actions = body.keyboard.content.rows.flatMap((r) => r.buttons.map((b) => b.action))
        assert.ok(actions.length > 0)
        assert.ok(actions.every((a) => a.type === 2 && a.enter && a.data.startsWith('/祈愿')))
        const [width, height] = uploads.pop()
        t.diagnostic(
          (privateChat ? '私聊' : '群聊') + command + ' ' + width + '×' + height + ' ' + actions.length + ' 键'
        )
        if (command === '/祈愿百连') assert.ok(height > 5000)
        return actions.map((a) => a.data)
      }
      const cmds = await send(text)
      if (privateChat) assert.ok(!cmds.includes('/祈愿欧皇榜'))
      if (text === '/祈愿单抽池2') {
        assert.equal(cmds[1], '/祈愿十连池2')
        await send(cmds[1])
        assert.equal(player.pools.char2.total, 11)
        assert.equal(player.pools.char1.total, 45)
        assert.equal(player.daily.count, 2)
      }
      if (text === '/祈愿定轨') {
        const choose = cmds.find(c => c === '/祈愿定轨测试武器')
        assert.ok(choose)
        player.pools.weapon = { picked: '旧武器', fate: 1, total: 35 }
        const ask = await send(choose, true)
        assert.match(ask.content, /60 秒/)
        const cancelled = await send(ask.commands[1], true)
        assert.match(cancelled.content, /已取消/)
        assert.equal(player.pools.weapon.fate, 1)
        const again = await send(choose, true)
        const done = await send(again.commands[0], true)
        assert.match(done.content, /已定轨/)
        assert.equal(player.pools.weapon.picked, '测试武器')
        assert.equal(player.pools.weapon.fate, 0)
        assert.equal(player.daily.count, 0)
        await send(done.commands[0])
        assert.equal(player.pools.weapon.total, 36)
      }
      if (text === '/祈愿记录五星2') {
        const next = cmds.find((c) => c === '/祈愿记录五星3')
        assert.ok(next)
        const last = await send(next)
        assert.ok(last.includes('/祈愿记录五星2'))
        assert.ok(!last.includes('/祈愿记录五星4'))
        assert.equal(player.daily.count, 0)
      }
    }
  }
})

test('图片上传失败只回退当前结果，文字仍带按钮且不重复抽卡', async (t) => {
  const app = createTestApp()
  t.after(() => app.dispose())
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\nrecallNoGold: 0\n')
  const { registerRenderTarget } = await load('model/render.js')
  const { createContext } = await load('lib/event.js')
  const { one } = await load('model/features/gacha/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  t.after(registerRenderTarget('fixture', () => Buffer.from('image')))
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  const event = app.events.groupMessage({ platform: 'qq-bot', text: '/祈愿单抽武器', groupId: 'group', userId: 'user' })
  app.actions.on('media.resource.capabilities', () => [
    createResult(ResultCode.Ok, 'local', {
      usages: { message: { available: true, upload: true, scope: 'conversation' } }
    })
  ])
  let attempts = 0
  app.actions.on('message.send', () =>
    ++attempts === 1
      ? [{ code: ResultCode.Fail, message: '媒体上传失败' }]
      : [{ code: ResultCode.Ok, data: { id: 'ok' } }]
  )
  const result = await app.invoke(event, () => one(createContext(event)))
  assert.deepEqual(result.errors, [])
  assert.equal(result.messages.length, 2)
  assert.match(result.messages[1].text, /武器池/)
  assert.deepEqual(result.messages[1].commands, ['/祈愿记录', '/祈愿统计', '/祈愿卡池'])
  const player = getPlayer('group', 'user')
  assert.equal(player.total, 1)
  assert.equal(player.daily.count, 1)
})

test('同一毫秒的并发卡片使用独立的云崽模板路径', async (t) => {
  const { load } = sandbox()
  const { registerRenderTarget, renderTo, TPL_RECORD } = await load('model/render.js')
  const ids = []
  const now = Date.now()
  t.mock.method(Date, 'now', () => now)
  t.after(
    registerRenderTarget('paths', (_, payload) => {
      ids.push(payload.saveId)
      return Buffer.from('image')
    })
  )
  await Promise.all(['玩家甲', '玩家乙'].map((title) => renderTo(TPL_RECORD, 'gw-record', { title })))
  assert.equal(new Set(ids).size, 2)
})

test('帮助图和文字提示指令唯一可用，记录翻页与实际页码一致', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\n')
  const { help } = await load('model/features/help/handlers.js')
  const { record } = await load('model/features/record/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  const rules = Object.values(await load('model/commands.js')).flatMap((p) => p.rule)
  let data, text, rows
  const { registerRenderTarget } = await load('model/render.js')
  t.after(registerRenderTarget('preview', (_, payload) => {
    data = payload
    return Buffer.from('card')
  }))
  const e = { group_id: 'g', user_id: 'u', isGroup: true, sendCard: (_, buttons, fallback) => {
    text = fallback
    rows = buttons.flat().map((b) => b[1])
  } }
  await help(e)
  const items = data.groups.flatMap((g) => g.items)
  assert.equal(items.length, 16)
  const commands = items.flatMap((it) => it.cmd.split('、'))
  for (const cmd of commands) assert.ok(text.includes(cmd), cmd)
  for (const cmd of [...commands, ...[text, ...items.map((it) => it.desc)].join('\n').match(/[/＃#／][一-龥0-9]+/g)]) {
    assert.ok(cmd.startsWith('/祈愿'), cmd)
    assert.equal(rules.filter((r) => r.reg.test(cmd)).length, 1, cmd)
  }
  getPlayer('g', 'u').stars5 = Array.from({ length: 41 }, () => ({ t: Date.now(), name: '测试', pool: 'char1', pity: 42 }))
  for (const page of [1, 2, 3]) {
    await record({ ...e, msg: '/祈愿记录五星' + page })
    const cmd = page < 3 ? '/祈愿记录五星' + (page + 1) : '/祈愿记录'
    assert.equal(data.hint, '')
    assert.ok(text.includes('「' + cmd + '」'))
    assert.ok(rows.includes(cmd))
  }
})

test('武器名有歧义时只提示完整指令，不重置定轨值', async () => {
  const { load, save } = sandbox()
  save('data/wish/banners.json', { updated: Date.now(), banners: {
    ...banners, weapon: { ...banners.weapon, up5Weapon: [{ name: '测试剑' }, { name: '测试弓' }] }
  }, history: [] })
  const { pick } = await load('model/features/pool/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  const p = getPlayer('g', 'u')
  p.pools.weapon = { picked: '测试弓', fate: 2 }
  const before = structuredClone(p)
  const e = { group_id: 'g', user_id: 'u', reply: (s) => replies.push(s) }
  const replies = []
  await pick({ ...e, msg: '/祈愿定轨测试' })
  assert.deepEqual(p, before)
  assert.match(replies[0], /\/祈愿定轨测试剑\n\/祈愿定轨测试弓/)
  await pick({ ...e, msg: '/祈愿定轨测试剑' })
  assert.deepEqual(p, before)
  const confirm = replies[1].match(/\/祈愿定轨确认[a-f0-9]+/)[0]
  await pick({ ...e, msg: confirm })
  assert.equal(p.pools.weapon.picked, '测试剑')
  assert.equal(p.pools.weapon.fate, 0)
})

test('仅明确拒绝图文组合时把说明移入图片，保留键盘且正文不重复', async () => {
  const { load } = sandbox()
  const { sendCard } = await load('lib/presentation/cardReply.js')
  const calls = []
  const message = {
    send: async ({ format }) => {
      calls.push(format.value)
      return calls.length === 1
        ? [{ code: ResultCode.Fail, media: { stage: 'prepare', reason: 'MESSAGE_COMBINATION_UNSUPPORTED' } }]
        : [{ code: ResultCode.Ok }]
    }
  }
  const rows = [[['记录', '/祈愿记录']]]
  let renders = 0
  await sendCard({ MessageId: 'm' }, message, [Buffer.from('original')], rows, '备用', '剩余 3 次', rows, async () => {
    renders++
    return Buffer.from('updated')
  })
  assert.equal(renders, 1)
  assert.equal(calls.length, 2)
  assert.match(JSON.stringify(calls[0]), /剩余 3 次/)
  assert.match(JSON.stringify(calls[1]), /BT.group/)
  assert.doesNotMatch(JSON.stringify(calls[1]), /剩余 3 次/)
})
