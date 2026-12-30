import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sandbox } from './fixture.mjs'

test('刷新合并并发请求，断网保留可用卡池和公告历史', async (t) => {
  const { load, root } = sandbox()
  const { getPool, refreshBanners } = await load('model/wish/banner.js')
  const request = t.mock.method(globalThis, 'fetch', async (url) => {
    const list = url.includes('getAnnList')
      ? [{ list: [{ ann_id: 1, title: '「新卡池」祈愿', tag_label: '扭蛋' }] }]
      : [{ ann_id: 1, content: '本祈愿属于「角色活动祈愿-2」5星角色「测试角色」' }]
    return Response.json({ retcode: 0, data: { list } })
  })
  const refresh = () => refreshBanners({ meta: false })
  const results = await Promise.all([refresh(), refresh()])
  assert.ok(results.every((r) => r.ok))
  assert.equal(request.mock.callCount(), 2)
  assert.equal(getPool('char2').name, '新卡池')
  assert.equal(getPool('char1').name, 'char1')
  const file = join(root, 'data/wish/banners.json')
  const saved = readFileSync(file, 'utf8')
  assert.equal(JSON.parse(saved).history.length, 1)
  request.mock.mockImplementation(async () => {
    throw new Error('offline')
  })
  assert.equal((await refresh()).ok, false)
  assert.equal(readFileSync(file, 'utf8'), saved)
  assert.equal(getPool('char2').name, '新卡池')
})

test('云崽首次迁移旧插件目录，保留源档并在首次读取前完成', async (t) => {
  const { load, root, save } = sandbox()
  save('data/wish/records.json', { version: 1, players: { 'g:u': { total: 123 } } })
  const legacy = join(root, '..', 'DPS-plugin')
  mkdirSync(legacy)
  renameSync(join(root, 'data'), join(legacy, 'data'))
  await load('index.js')
  const { getPool, stopScheduler } = await load('model/wish/banner.js')
  t.after(stopScheduler)
  const { getPlayer } = await load('model/wish/store.js')
  assert.equal(getPlayer('g', 'u').total, 123)
  assert.equal(getPool('char2').name, 'char2')
  assert.deepEqual(
    readFileSync(join(root, 'data/wish/records.json')),
    readFileSync(join(legacy, 'data/wish/records.json'))
  )
})
