import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTestApp } from 'alemonjs/testing'
import { sandbox } from './fixture.mjs'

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
          UserId: text === '#模拟抽卡统计' ? 'stats' : 'user-' + id,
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
    ['#单抽', /角色池/],
    ['＃十连池2', /角色池2/],
    ['抽卡武器', /武器池/],
    ['#抽卡常驻', /常驻池/],
    ['#定轨测试武器', /测试武器/],
    ['#百连', /还没开启/],
    ['#卡池更新', /权限/],
    ['#卡池', /char1/],
    ['#模拟抽卡统计', /统计/],
    ['#模拟抽卡记录', /记录/],
    ['#欧皇榜', /欧皇/],
    ['#抽卡插件更新日志', /更新日志/],
    ['#抽卡插件更新', /主人/],
    ['#抽卡插件强制更新', /主人/]
  ]) {
    const replies = await send(msg)
    assert.equal(replies.length, 1, msg)
    assert.match(replies[0], expected, msg)
  }
  assert.match((await send('/模拟抽卡帮助', true))[0], /单抽/)
  assert.match((await send('单抽', true))[0], /角色池/)
  assert.deepEqual(await send('#抽卡记录'), [])
  assert.deepEqual(await send('#抽卡统计'), [])
  await app.unmount('gacha-plugin')
  assert.deepEqual(await send('#单抽'), [])
  await app.mount(plugin, undefined, 'gacha-plugin')
  const afterReload = await send('#单抽')
  assert.equal(afterReload.length, 1)
  assert.match(afterReload[0], /角色池/)
})
