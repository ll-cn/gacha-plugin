import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sandbox, banners } from './fixture.mjs'

const { load } = sandbox()
const { POOL_INIT, rollMany, rollOnce } = await load('model/wish/gacha.js')

test('v1.5.5 四池固定随机序列，逐抽结果与最终状态', (t) => {
  let seed = 12345
  t.mock.method(Math, 'random', () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32)
  const hash = createHash('sha256')
  for (const [pool, banner] of Object.entries(banners)) {
    const state = { ...POOL_INIT[pool] }
    const items = rollMany(pool, banner, state, 1000)
    hash.update(JSON.stringify([items, state]))
  }
  assert.equal(hash.digest('hex'), '4186c736bd2b738a0a41aa2dff216e243aa4100ab27536d04576e89bceb14f59')
})

test('角色大保底与武器满定轨', () => {
  for (const pool of ['char1', 'char2', 'weapon']) {
    const state = { ...POOL_INIT[pool], g5: true, p5: 89 }
    if (pool === 'weapon') Object.assign(state, { picked: '测试武器', fate: 2, p5: 79 })
    const hit = rollOnce(pool, banners[pool], state)
    assert.equal(hit.name, pool === 'weapon' ? '测试武器' : '测试角色')
    assert.equal(state.p5, 0)
    assert.equal(state.g5, false)
    if (pool === 'weapon') assert.equal(state.fate, 0)
  }
})
