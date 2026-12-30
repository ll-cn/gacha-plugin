import { test } from 'node:test'
import assert from 'node:assert/strict'
import { banners, sandbox } from './fixture.mjs'

function capture(isGroup = true) {
  const messages = []
  return {
    messages, user_id: 'u', group_id: isGroup ? 'room' : '', isGroup,
    sendCard(images, rows, fallback, caption, failureRows) {
      messages.push({ images, rows, commands: rows.flat().map(x => x[1]), fallback, caption, failureRows })
      return { message_id: 'sent' }
    },
    reply(text) { messages.push({ fallback: text }) }
  }
}

test('出金反馈只读结算快照，百连汇总、双金保底、武器变化及次数正确', async () => {
  const { load } = sandbox()
  const { drawCaption } = await load('model/features/gacha/caption.js')
  const { settleDraw } = await load('model/features/gacha/service.js')
  const { getPlayer } = await load('model/wish/store.js')
  const args = { groupId: 'room', userId: 'u', poolId: 'char1', banner: banners.char1, count: 1, limit: 2 }
  const player = getPlayer('room', 'u')
  player.pools.char1 = { total: 89, p5: 89, g5: true }
  const first = settleDraw(args)
  const second = settleDraw(args)
  assert.equal(first.remaining, 1)
  assert.equal(first.state.total, 90)
  assert.equal(second.state.total, 91)
  assert.equal(second.remaining, 0)
  assert.equal(settleDraw(args), null)
  assert.match(drawCaption({ ...first, poolId: 'char1' }), /心愿达成.*\n今日剩余 1 次/)
  const miss = { name: '常驻', rank: 5, pity: 76 }
  const win = { name: '目标', rank: 5, isUp: true, pity: 6 }
  const result = { items: [miss, win], state: { g5: false }, poolId: 'char1' }
  assert.match(drawCaption(result), /双星/)
  assert.doesNotMatch(drawCaption(result), /下.*必|剩余/)
  assert.match(drawCaption({ ...result, items: [win, miss], state: { g5: true } }), /下一位五星角色必/)
  assert.match(drawCaption({ ...result, items: [win] }), /提前/)
  const many = [win, miss, { rank: 4, isUp: true }, ...Array(97).fill({ rank: 3 })]
  assert.match(drawCaption({ ...result, items: many }), /五星 2 件 · 四星 1 件 · 五星 UP 1 件/)
  const weapon = { poolId: 'weapon', previousFate: 1, state: { picked: '目标', fate: 2 }, items: [miss] }
  assert.match(drawCaption(weapon), /增加了 1 点.*\n下一件五星/)
  assert.doesNotMatch(drawCaption(weapon, false), /增加|下一件/)
  assert.match(drawCaption({ ...weapon, state: { picked: '目标', fate: 0 }, items: [win] }), /心愿达成/)
})

test('确认绑定玩家、群、卡池和武器抽数，支持取消、过期、防重放', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'textOnly: false\n')
  save('data/wish/banners.json', { updated: Date.now(), banners: {
    ...banners, weapon: { ...banners.weapon, up5Weapon: [{ name: '剑' }, { name: '弓' }] }
  }, history: [] })
  const { pick } = await load('model/features/pool/path.js')
  const { getPlayer } = await load('model/wish/store.js')
  const { currentBanners } = await load('model/wish/banner.js')
  const p = getPlayer('room', 'u')
  p.pools.weapon = { picked: '剑', fate: 2, total: 42 }
  const e = capture()
  async function send(msg, extra = {}) {
    await pick({ ...e, msg, ...extra })
    return e.messages.at(-1)
  }
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const ask = async () => (await send('/祈愿定轨弓')).commands
  await send('/祈愿定轨剑')
  assert.equal(p.pools.weapon.fate, 2)
  const [cmd, cancel] = await ask()
  for (const extra of [{ user_id: 'v' }, { group_id: 'elsewhere' }]) {
    assert.match((await send(cmd, extra)).fallback, /失效/)
  }
  assert.match((await send(cancel)).fallback, /取消/)
  assert.match((await send(cmd)).fallback, /失效/)
  const [expired] = await ask()
  now += 61000
  assert.match((await send(expired)).fallback, /失效/)
  const [old] = await ask()
  p.pools.weapon.total++
  assert.match((await send(old)).fallback, /失效/)
  const [changed] = await ask()
  currentBanners().weapon.name = '新一期'
  assert.match((await send(changed)).fallback, /失效/)
  const [first] = await ask()
  const [last] = await ask()
  assert.match((await send(first)).fallback, /失效/)
  assert.equal(p.pools.weapon.fate, 2)
  assert.match((await send(last)).fallback, /已定轨「弓」/)
  assert.equal(p.pools.weapon.fate, 0)
  assert.match((await send(last)).fallback, /失效/)
})

test('次数耗尽和私聊过滤操作，异常文本保留有效入口', async (t) => {
  const { load, save } = sandbox()
  save('config/config.yaml', 'textOnly: false\ndailyLimit: 1\nrecallNoGold: 0\n')
  const { registerRenderTarget } = await load('model/render.js')
  t.after(registerRenderTarget('test', () => Buffer.from('ok')))
  const { one, hundred } = await load('model/features/gacha/handlers.js')
  const { stat, record, rank } = await load('model/features/record/handlers.js')
  const { help } = await load('model/features/help/handlers.js')
  const { banner, pick } = await load('model/features/pool/handlers.js')
  const e = capture(false)
  await rank(e)
  assert.deepEqual(e.messages.at(-1).commands, ['/祈愿统计', '/祈愿记录'])
  await hundred(e)
  assert.ok(e.messages.at(-1).commands.includes('/祈愿单抽'))
  await stat(e)
  assert.equal(e.messages.at(-1).commands.length, 2)
  await record(e)
  assert.equal(e.messages.at(-1).commands.length, 3)
  e.msg = '/祈愿单抽'
  await one(e)
  assert.match(e.messages.at(-1).caption, /已用完/)
  await one(e)
  assert.match(e.messages.at(-1).fallback, /机会用完/)
  await help(e)
  await banner(e)
  await stat(e)
  e.msg = '/祈愿定轨'
  await pick(e)
  for (const { commands } of e.messages.slice(4)) {
    assert.ok(commands.length)
    assert.ok(commands.every(cmd => !/欧皇榜|单抽|十连|百连/.test(cmd)))
  }
})

test('排名计算覆盖榜外，群对比排除自己和小样本，私聊不引用群体', async () => {
  const { load } = sandbox()
  const { personalRank, leaderboard, comparison } = await load('model/features/record/service.js')
  const member = (uid, total, star5 = 3) => ({ uid, pools: { char1: { total, star5 } } })
  const players = Array.from({ length: 12 }, (_, i) => member(String(i), 60 + i * 3))
  const all = leaderboard(players)
  assert.equal(personalRank(all.slice(0, 1), players[0]), '')
  assert.match(personalRank(all, players[0]), /比第二名.*少用 1.0 抽/)
  assert.match(personalRank(all, players[11]), /第 12 名/)
  assert.match(personalRank(all, players[1]), /多 1.0 抽/)
  assert.match(personalRank(all, member('new', 12, 0)), /8 抽并获得一次五星/)
  assert.match(comparison(players[0], players.slice(0, 3)), /不足/)
  assert.match(comparison(players[0], players.slice(0, 4)), /少用 2.0 抽/)
  assert.equal(comparison(players[0], null), '')
})

test('当期武器池空缺时，定轨与抽卡沿用同一历史池并标明来源', async t => {
  const { load, save } = sandbox()
  const { weapon, ...rest } = banners
  save('config/config.yaml', 'textOnly: false\n')
  save('data/wish/banners.json', {
    updated: Date.now(), banners: rest, history: [{ ...weapon, startTs: 1, endTs: 2 }]
  })
  const { pick } = await load('model/features/pool/path.js')
  const { getPool } = await load('model/wish/banner.js')
  const { getPlayer } = await load('model/wish/store.js')
  const { registerRenderTarget } = await load('model/render.js')
  t.after(registerRenderTarget('test', () => Buffer.from('ok')))
  const e = capture()
  e.msg = '/祈愿定轨'
  await pick(e)
  const menu = e.messages[0]
  assert.match(menu.caption, /历史池/)
  const target = getPool('weapon').up5Weapon[0].name
  e.msg = menu.commands.find(cmd => cmd === '/祈愿定轨' + target)
  assert.ok(e.msg)
  await pick(e)
  assert.match(e.messages[1].fallback, /历史池.*已定轨/)
  assert.equal(getPlayer('room', 'u').pools.weapon.picked, target)
})

test('对照实际模板正文，正常图文不重复，拒收组合后仅图片保留一次说明', async t => {
  const { readFileSync } = await import('node:fs')
  const { default: template } = await import('art-template')
  const { load, save } = sandbox()
  save('config/config.yaml', 'textOnly: false\nrecallNoGold: 0\n')
  const { registerRenderTarget } = await load('model/render.js')
  const { sendResult } = await load('model/features/gacha/presentation.js')
  const { pick } = await load('model/features/pool/path.js')
  const { stat, rank } = await load('model/features/record/handlers.js')
  const { getPlayer } = await load('model/wish/store.js')
  for (const [i, uid] of ['u', 'a', 'b', 'c'].entries()) {
    getPlayer('room', uid).pools.char1 = { total: 160 + 12 * i, star5: 4 }
  }
  t.after(registerRenderTarget('text-check', (_, data) => {
    const html = template.render(readFileSync(data.tplFile, 'utf8'), data)
    return Buffer.from(html.split('<body>')[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))
  }))
  globalThis.segment = { button: (...rows) => ({ type: 'button', rows }) }
  t.after(() => { delete globalThis.segment })
  const e = { user_id: 'u', group_id: 'room', isGroup: true, msg: '/祈愿定轨' }
  const gold = { rank: 5, name: '测试角色', pity: 75, isUp: false }
  const draw = (poolId, items, state = {}) => () => sendResult(e, {
    poolId, banner: banners[poolId], items, count: items.length, remaining: 2, state
  })
  const blue = { rank: 3, name: '冷刃' }
  for (const run of [
    draw('char1', [gold], { g5: true }),
    draw('weapon', [gold, ...Array(9).fill(blue)], { picked: '测试武器', fate: 1 }),
    draw('standard', [gold, ...Array(99).fill(blue)]),
    () => pick(e), () => stat(e), () => rank(e)
  ]) {
    const attempts = []
    e.reply = parts => {
      attempts.push(parts)
      return attempts.length > 1
    }
    await run()
    assert.equal(attempts.length, 2)
    const [normal, retry] = attempts
    assert.equal(normal.at(-1).type, 'button')
    assert.equal(retry.at(-1).type, 'button')
    assert.ok(!retry.some(part => typeof part === 'string'))
    const lines = normal.at(-2).trim().split('\n')
    const imageText = parts => parts.filter(Buffer.isBuffer).map(b => b.toString()).join(' ')
    for (const line of lines) {
      assert.ok(!imageText(normal).includes(line), line)
      assert.equal(imageText(retry).split(line).length, 2, line)
    }
  }
})
