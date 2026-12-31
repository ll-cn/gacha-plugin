import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sandbox } from './fixture.mjs'

test('云崽入口读取旧档，续接保底、定轨、历史与自定义字段', async (t) => {
  const { load, save, root } = sandbox()
  const old = {
    gid: 'g',
    uid: 'u',
    total: 89,
    custom: 42,
    records: [{ name: '旧记录' }],
    stars5: [{ name: '旧五星' }],
    pools: { char1: { total: 89, p5: 89, g5: true }, weapon: { p5: 79, picked: '测试武器', fate: 2 } }
  }
  save('data/wish/records.json', { version: 1, players: { 'g:u': old, 'other:u': old } })
  const { apps } = await load('index.js')
  const { stopScheduler } = await load('model/wish/banner.js')
  t.after(stopScheduler)
  assert.deepEqual(Object.keys(apps).sort(), ['admin', 'gacha', 'help', 'pool', 'record'])
  for (const Plugin of Object.values(apps)) {
    const plugin = new Plugin()
    for (const rule of plugin.rule) assert.equal(typeof plugin[rule.fnc], 'function')
  }
  const gacha = new apps.gacha()
  for (const msg of ['/单抽', '/单抽武器']) {
    assert.equal(await gacha.one({ group_id: 'g', user_id: 'u', msg, reply() {} }), true)
  }
  const db = JSON.parse(readFileSync(join(root, 'data/wish/records.json')))
  const player = db.players['g:u']
  assert.deepEqual(db.players['other:u'], old)
  assert.equal(player.custom, 42)
  assert.equal(player.total, 91)
  assert.equal(player.records[0].name, '旧记录')
  assert.deepEqual(
    player.stars5.map((i) => i.name),
    ['旧五星', '测试角色', '测试武器']
  )
  assert.equal(player.pools.weapon.fate, 0)
  assert.equal(player.pools.char1.p5, 0)
})

test('同一玩家并发不透支，主人不限次，群之间独立', async () => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'configVersion: 1\ntextOnly: true\ndailyLimit: 1\nrecallNoGold: 0\n')
  const { ten, hundred } = await load('model/features/gacha/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  const replies = []
  const e = { msg: '/十连', user_id: 'u', group_id: 'g', reply: (msg) => replies.push(msg) }
  await Promise.all(Array.from({ length: 8 }, () => ten(e)))
  assert.equal(replies.filter((msg) => msg.includes('次抽卡机会用完')).length, 7)
  assert.equal(getPlayer('g', 'u').total, 10)
  await ten({ ...e, group_id: 'other' })
  await hundred({ ...e, msg: '/抽卡百连', isMaster: true })
  assert.equal(getPlayer('g', 'u').total, 110)
  assert.equal(getPlayer('other', 'u').total, 10)
})

test('读取异常保留原文件，修复后可重新读取', async () => {
  const { load, save, root } = sandbox()
  const { getPlayer, flush } = await load('model/wish/store.js')
  for (const broken of ['{"version":1,"players":', '{"players":[]}']) {
    save('data/wish/records.json', broken)
    assert.throws(() => getPlayer('g', 'u'), /保留原文件/)
    flush()
    assert.equal(readFileSync(join(root, 'data/wish/records.json'), 'utf8'), broken)
  }
  save('data/wish/records.json', { version: 1, players: { 'g:u': { total: 30 } } })
  assert.equal(getPlayer('g', 'u').total, 30)
})

test('重复启动只注册一组定时器，卸载取消后台刷新并写回未落盘的定轨', async (t) => {
  const { load, root } = sandbox()
  const { lifecycle } = await load('lib/app/lifecycle.js')
  const { pick } = await load('model/features/pool/handlers.js')
  const active = new Set()
  const schedule = (_, delay) => {
    const timer = { delay, unref() {} }
    active.add(timer)
    return timer
  }
  for (const name of ['setTimeout', 'setInterval']) t.mock.method(globalThis, name, schedule)
  for (const name of ['clearTimeout', 'clearInterval']) t.mock.method(globalThis, name, (timer) => active.delete(timer))
  lifecycle.onCreated()
  lifecycle.onCreated()
  assert.deepEqual(
    [...active].map((timer) => timer.delay),
    [8000, 360 * 60000]
  )
  await pick({ group_id: 'g', user_id: 'u', msg: '/定轨测试武器', reply() {} })
  lifecycle.onDispose()
  assert.equal(active.size, 0)
  const db = JSON.parse(readFileSync(join(root, 'data/wish/records.json')))
  assert.equal(db.players['g:u'].pools.weapon.picked, '测试武器')
  lifecycle.onCreated()
  assert.equal(active.size, 2)
  lifecycle.onDispose()
  assert.equal(active.size, 0)
})
