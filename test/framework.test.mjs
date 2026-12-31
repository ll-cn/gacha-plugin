import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestApp } from 'alemonjs/testing'
import { sandbox, banners } from './fixture.mjs'

test('ALemonJS 注册、群聊与私聊、权限、命令冲突和卸载', async (t) => {
  const app = createTestApp()
  t.after(() => app.dispose())
  const { load, save } = sandbox()
  save('data/wish/records.json', {
    version: 1,
    players: {
      'room:stats': { gid: 'room', uid: 'stats', total: 20, pools: { char1: { total: 20, star5: 1 } } }
    }
  })
  const { default: plugin } = await load('lib/index.js')
  await app.mount(plugin, undefined, 'gacha-plugin')
  let id = 0
  async function send(text, privateChat = false) {
    const event = privateChat ? app.events.privateMessage : app.events.groupMessage
    const result = await app.dispatch(
      event(
        { text },
        {
          UserId: text === '/模拟抽卡统计' ? 'stats' : 'user-' + id,
          ...(privateChat ? {} : { ChannelId: 'room' }),
          MessageId: String(++id),
          OccurredAt: Date.now()
        }
      )
    )
    assert.deepEqual(result.errors, [], text)
    return result.messages.map((m) => m.text)
  }
  for (const [msg, expected] of [
    ['/祈愿', /角色池/],
    ['/祈愿 角色池2', /角色池2/],
    ['/祈愿单抽', /角色池/],
    ['/祈愿十连池2', /角色池2/],
    ['/祈愿武器', /武器池/],
    ['/祈愿常驻', /常驻池/],
    ['/祈愿定轨测试武器', /测试武器/],
    ['/祈愿定轨测试武器', /测试武器/],
    ['/祈愿定轨 测试武器', /测试武器/],
    ['/ 祈愿单抽武器', /武器池/],
    ['/模拟抽卡帮助', /\/祈愿单抽/],
    ['/祈愿百连', /\/祈愿百连/],
    ['/祈愿百连', /还没开启/],
    ['/祈愿卡池更新', /权限/],
    ['/祈愿卡池', /char1/],
    ['/模拟抽卡统计', /统计/],
    ['/模拟抽卡记录', /记录/],
    ['/祈愿欧皇榜', /欧皇/],
    ['/抽卡插件更新日志', /更新日志/],
    ['/抽卡插件更新', /主人/],
    ['/抽卡插件强制更新', /主人/]
  ]) {
    const replies = await send(msg)
    assert.equal(replies.length, 1, msg)
    assert.match(replies[0], expected, msg)
  }
  assert.match((await send('/模拟抽卡帮助', true))[0], /祈愿单抽/)
  assert.match((await send('/祈愿单抽', true))[0], /角色池/)
  assert.deepEqual(await send('/抽卡记录'), [])
  assert.deepEqual(await send('/抽卡统计'), [])
  await app.unmount('gacha-plugin')
  assert.deepEqual(await send('/祈愿单抽'), [])
  await app.mount(plugin, undefined, 'gacha-plugin')
  const afterReload = await send('/祈愿单抽')
  assert.equal(afterReload.length, 1)
  assert.match(afterReload[0], /角色池/)
})

test('所有指令只接受 /，拒绝旧前缀与无前缀', async () => {
  const { load } = sandbox()
  const { help, admin, record, pool, gacha } = await load('model/commands.js')
  const rules = [help, admin, record, pool, gacha].flatMap((p) => p.rule)
  const cases = [
    [help, ['祈愿帮助']],
    [admin, ['祈愿插件更新日志', '祈愿插件强制更新', '祈愿插件更新']],
    [record, ['祈愿统计', '祈愿记录五星2', '祈愿欧皇榜']],
    [pool, ['祈愿卡池更新', '祈愿卡池', '祈愿定轨测试武器']],
    [gacha, ['祈愿百连', '祈愿单抽池2', '祈愿十连武器']]
  ]
  for (const prefix of ['/', '／', '#', '＃', '']) {
    for (const [group, commands] of cases) {
      assert.equal(group.rule.length, commands.length)
      commands.forEach((cmd, index) => {
        const msg = prefix + cmd
        assert.equal(rules.find((r) => r.reg.test(msg)), prefix === "/" ? group.rule[index] : undefined, msg)
      })
    }
    for (const cmd of ['抽卡记录', '抽卡统计', '抽卡历史', '抽卡', '单抽', '十连', '卡池', '定轨', '欧皇榜', '百连', '祈愿分析', '祈愿记录链接', '祈愿卡池历史', '祈愿十连记录', '祈愿出金了']) {
      assert.ok(!rules.some((r) => r.reg.test(prefix + cmd)), prefix + cmd)
    }
  }
})

for (const legacy of [false, true]) {
  test('双端指令与误触保护，旧短指令' + (legacy ? '开启' : '关闭'), (t) => checkCommands(t, legacy))
}

async function checkCommands(t, legacy) {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\nlegacyCommands: ' + legacy + '\ntextOnly: true\nrecallNoGold: 0\n')
  const app = createTestApp()
  t.after(() => app.dispose())
  const { default: plugin } = await load('lib/index.js')
  await app.mount(plugin, undefined, 'gacha-plugin')
  const { apps } = await load('index.js')
  const { stopScheduler } = await load('model/wish/banner.js')
  stopScheduler()
  const plugins = Object.values(apps).map((Ctor) => new Ctor()).sort((a, b) => a.priority - b.priority)
  const { getPlayer } = await load('model/wish/store.js')
  let id = 0
  async function run(host, msg, expected) {
    const user = 'prefix-' + ++id
    const player = getPlayer('room', user)
    const before = structuredClone(player)
    let replies = []
    if (host === 'alemon') {
      const event = app.events.groupMessage({ text: msg }, { UserId: user, ChannelId: 'room', MessageId: String(id) })
      const result = await app.dispatch(event)
      assert.deepEqual(result.errors, [], msg)
      replies = result.messages.map((m) => m.text)
    } else {
      const event = { msg, user_id: user, group_id: 'room', isGroup: true, reply: (text) => replies.push(text) }
      for (const p of plugins) {
        const rule = p.rule.find((r) => r.reg.test(msg))
        if (!rule) continue
        await p[rule.fnc](event)
        break
      }
    }
    const label = host + ' ' + msg
    assert.equal(replies.length, expected ? 1 : 0, label)
    if (!expected || msg.includes('武器定轨')) assert.deepEqual(player, before, label)
    if (!expected) return
    assert.doesNotMatch(replies[0], /[#＃／][一-龥]|\/(?!祈愿)[一-龥]/, label)
    if (Array.isArray(expected)) {
      const [pool, count] = expected
      assert.equal(player.total, count, label)
      assert.equal(player.pools[pool].total, count, label)
    } else assert.match(replies[0], expected, label)
  }

  const cases = [
    ['模拟抽卡帮助 模拟抽卡说明 模拟抽卡help 抽卡插件帮助 抽卡插件说明 抽卡插件HELP', /\/祈愿统计/],
    ['抽卡插件更新日志 抽卡插件更新说明 抽卡插件changelog', /更新日志/],
    ['抽卡插件更新 抽卡插件升级 抽卡插件update 抽卡插件强制更新', /主人/],
    ['祈愿武器定轨测试武器 祈愿单抽武器定轨测试武器 抽卡武器定轨测试武器', /请.*\/祈愿定轨/],
    ['祈愿帮助 祈愿说明 祈愿HELP', /\/祈愿统计/],
    ['祈愿卡池更新 祈愿卡池刷新 祈愿卡池同步 祈愿更新卡池', /权限/],
    ['祈愿卡池 祈愿卡池列表 祈愿卡池一览', /\/祈愿武器/],
    ['祈愿定轨', /\/祈愿定轨测试武器/],
    ['祈愿统计 祈愿记录 祈愿历史2', /\/祈愿/],
    ['祈愿记录五星2 祈愿历史5星2', /五星.*\/祈愿/],
    ['祈愿欧皇榜', /20 抽.*\/祈愿/],
    ['祈愿百连 祈愿百连武器', /\/祈愿百连/],
    ['祈愿插件更新日志 祈愿插件更新说明 祈愿插件changelog', /更新日志/],
    ['祈愿常驻', ['standard', 10]],
    ['祈愿池2 祈愿十连二池', ['char2', 10]],
    ['祈愿分析 祈愿抽卡记录 祈愿卡池详情 祈愿卡池历史 祈愿今天出金了 祈愿十连记录 祈愿单抽出金了 祈愿定轨/祈愿十连', null],
    ['卡池更新 卡池刷新 卡池同步', /权限/],
    ['卡池 卡池列表 卡池一览', /\/祈愿武器/],
    ['定轨', /\/祈愿定轨测试武器/],
    ['定轨测试武器', /已定轨「测试武器」/],
    ['模拟抽卡记录 模拟抽卡历史2 模拟抽卡统计', /\/祈愿/],
    ['模拟抽卡记录五星2 模拟抽卡历史5星2', /五星.*\/祈愿/],
    ['欧皇榜', /20 抽.*\/祈愿/],
    ['百连 抽卡百连武器', /\/祈愿百连/],
    ['单抽', ['char1', 1]],
    ['单抽武器', ['weapon', 1]],
    ['抽卡 十连 抽一次 来一发 来十连', ['char1', 10]],
    ['抽卡池2 十连二池', ['char2', 10]],
    ['抽卡常驻', ['standard', 10]],
    ['十连武器', ['weapon', 10]],
    ['祈愿 祈愿十连', ['char1', 10]],
    ['祈愿单抽池2', ['char2', 1]],
    ['祈愿武器', ['weapon', 10]],
    ['祈愿定轨测试武器', /已定轨「测试武器」/],
    ['祈愿插件更新 祈愿插件强制更新', /主人/],
    ['祈愿卡池更新', /权限/],
    ['抽卡记录 抽卡统计 抽卡历史 抽卡HELP 抽卡分析 抽卡链接 抽卡更新 卡池历史 卡池详情 来一发试试 单抽出金了 抽卡真难', null]
  ]
  // 从实际按钮布局取指令，在两套宿主入口分别验证结果与落库池子。
  const buttons = await load('model/features/buttons.js')
  const layouts = [
    ...Object.values(buttons.shortcuts),
    buttons.bannerButtons(Object.values(banners)),
    buttons.weaponButtons(['测试武器']),
    ...Object.keys(banners).map(pool => buttons.drawButtons(pool, true))
  ]
  for (const group of [true, false]) {
    for (const mode of ['help', 'stat', 'rank']) layouts.push(buttons.menuButtons(mode, group))
    for (const gold of [true, false]) {
      for (const page of [1, 2, 3]) layouts.push(buttons.recordButtons(group, gold, page, 3))
    }
  }
  const commands = new Set(layouts.flat(2).map(([, command]) => command))
  const expectedButtons = new Map([
    ['/祈愿定轨测试武器', /已定轨/], ['/祈愿定轨', /定轨测试武器/],
    ['/祈愿统计', /统计/], ['/祈愿卡池', /当前卡池/],
    ['/祈愿帮助', /祈愿统计/], ['/祈愿欧皇榜', /20 抽/]
  ])
  for (const [suffix, pool] of Object.entries({ '': 'char1', 池2: 'char2', 武器: 'weapon', 常驻: 'standard' })) {
    expectedButtons.set('/祈愿单抽' + suffix, [pool, 1])
    expectedButtons.set('/祈愿十连' + suffix, [pool, 10])
  }
  t.diagnostic('每个宿主回放 ' + commands.size + ' 种快捷指令')
  for (const host of ['alemon', 'yunzai']) {
    for (const cmd of commands) {
      const expected = /^\/祈愿记录(五星)?\d*$/.test(cmd)
        ? (cmd.includes('五星') ? /没有出过五星/ : /没有抽卡记录/)
        : expectedButtons.get(cmd)
      assert.ok(expected, cmd)
      await run(host, cmd, expected)
    }
    for (const prefix of ['/', '#', '＃', '／', '']) {
      for (const [names, expected] of cases) {
        for (const name of names.split(' ')) {
          const short = !/^(祈愿|抽卡插件|模拟抽卡)/.test(name)
          await run(host, prefix + name, prefix !== '/' || (short && !legacy) ? null : expected)
        }
      }
      await run(host, prefix + '祈愿\n单抽', null)
      await run(host, prefix + '祈愿 十连 武器', prefix === '/' ? ['weapon', 10] : null)
      await run(host, prefix + '抽卡 记录', null)
      await run(host, prefix + '抽卡 统计', null)
      await run(host, prefix + '抽卡 武器', prefix === '/' && legacy ? ['weapon', 10] : null)
    }
  }
}
