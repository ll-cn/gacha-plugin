import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { sandbox } from './fixture.mjs'

// 仅复制指定宿主的渲染链路与基类。隔离浏览器配置、模板缓存、玩家存档和网络。
const source = process.env.GACHA_YUNZAI
test('Miao-Yunzai 基类、模板、Puppeteer 截图、群聊与私聊组合回复', { skip: !source }, async (t) => {
  const { root, save, load } = sandbox()
  const host = resolve(root, '../..')
  const require = createRequire(resolve(source, 'package.json'))
  const moduleUrl = (name) => JSON.stringify(pathToFileURL(require.resolve(name)).href)
  const files = [
    'lib/plugins/plugin.js',
    'lib/puppeteer/puppeteer.js',
    'lib/renderer/Renderer.js',
    'renderers/puppeteer/lib/puppeteer.js'
  ]
  for (const file of files) {
    mkdirSync(dirname(join(host, file)), { recursive: true })
    copyFileSync(join(source, file), join(host, file))
  }
  const write = (file, body) => {
    mkdirSync(dirname(join(host, file)), { recursive: true })
    save('../../' + file, body)
  }
  write('package.json', {
    type: 'module',
    name: 'miao-yunzai',
    version: 'fixture',
    imports: { '#miao': './common.js' }
  })
  write('common.js', 'export const Common = {}')
  write('lib/config/config.js', 'export default {bot:{}}')
  for (const [name, target] of [
    ['puppeteer', 'puppeteer-core'],
    ['lodash', 'lodash']
  ]) {
    write('node_modules/' + name + '/package.json', { type: 'module', main: 'index.js' })
    write('node_modules/' + name + '/index.js', 'export {default} from ' + moduleUrl(target))
  }
  write(
    'lib/renderer/loader.js',
    `
    import Puppeteer from '../../renderers/puppeteer/lib/puppeteer.js'
    export const renderer = new Puppeteer({
      chromiumPath: process.env.GACHA_CHROME, args: ['--disable-gpu'],
      pageGotoParams:{waitUntil:'load',timeout:15000}
    })
    export default {getRenderer:()=>renderer}
  `
  )
  save('config/config.yaml', 'configVersion: 1\ntextOnly: false\nrecallNoGold: 0\n')
  const cwd = process.cwd()
  process.chdir(host)
  let renderer, Renderer, stopScheduler
  const errors = []
  globalThis.redis = { get: async () => null, set: async () => {} }
  globalThis.logger = {
    debug() {},
    mark() {},
    info() {},
    green: String,
    warn: (e) => errors.push(String(e)),
    error: (e) => errors.push(String(e))
  }
  globalThis.segment = { image: (file) => ({ type: 'image', file }), button: () => '' }
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline')
  })
  try {
    const { apps } = await load('index.js')
    ;({ stopScheduler } = await load('model/wish/banner.js'))
    // 使用固定卡池，避免截图超过 8 秒时触发宿主启动刷新。
    stopScheduler()
    ;({ renderer } = await load('../../lib/renderer/loader.js'))
    ;({ default: Renderer } = await load('../../lib/renderer/Renderer.js'))
    const { default: Base } = await load('../../lib/plugins/plugin.js')
    const { getPlayer } = await load('model/wish/store.js')
    const plugins = Object.values(apps)
      .map((C) => new C())
      .sort((a, b) => a.priority - b.priority)
    assert.ok(plugins.every((p) => p instanceof Base))
    async function invoke(msg, group = true) {
      const replies = []
      const event = {
        msg,
        user_id: 'u',
        group_id: group ? 'g' : undefined,
        isGroup: group,
        isMaster: true,
        reply: (payload) => replies.push(payload)
      }
      for (const p of plugins) {
        const rule = p.rule.find((r) => r.reg.test(msg))
        if (!rule) continue
        assert.equal(await p[rule.fnc](event), true)
        break
      }
      assert.equal(replies.length, 1, msg)
      return replies[0]
    }
    const plain = await invoke('/祈愿帮助')
    assert.equal(plain.type, 'image', errors.join(';'))
    assert.equal((await sharp(plain.file).metadata()).format, 'jpeg')
    globalThis.segment.button = (...rows) => ({ type: 'button', data: rows })
    for (const group of [true, false]) {
      const p = getPlayer(group ? 'g' : undefined, 'u')
      p.pools.char1 = { total: 20, star5: 1 }
      p.stars5 = Array.from({ length: 25 }, () => ({ name: '测试', rank: 5, t: Date.now(), pool: 'char1', pity: 20 }))
      for (const msg of [
        '/祈愿单抽池2',
        '/祈愿武器',
        '/祈愿定轨',
        '/祈愿卡池',
        '/祈愿帮助',
        '/祈愿记录五星',
        '/祈愿统计',
        ...(group ? ['/祈愿欧皇榜', '/祈愿百连'] : [])
      ]) {
        const reply = await invoke(msg, group)
        assert.ok(Array.isArray(reply), msg + ' ' + errors.join(';'))
        const keyboard = reply.at(-1)
        assert.equal(keyboard.type, 'button')
        const cmds = keyboard.data.flat().map((b) => {
          assert.ok(b.callback.startsWith('/祈愿'))
          assert.deepEqual(b.action, { type: 2, enter: true, data: b.callback })
          return b.callback
        })
        assert.ok(cmds.length > 0)
        assert.ok(cmds.every((cmd) => plugins.some((p) => p.rule.some((r) => r.reg.test(cmd)))))
        if (!group) assert.ok(!cmds.includes('/祈愿欧皇榜'))
        if (msg === '/祈愿单抽池2') {
          const again = keyboard.data[0][1]
          assert.equal(again.callback, '/祈愿十连池2')
          assert.deepEqual(again.action, { type: 2, enter: true, data: again.callback })
          const result = await invoke(again.action.data, group)
          assert.equal(result[0].type, 'image')
          assert.equal(typeof result[1], 'string')
          assert.equal(result[2].type, 'button')
          assert.equal(p.pools.char2.total, 11)
        }
        if (msg === '/祈愿记录五星') assert.ok(cmds.includes('/祈愿记录五星2'))
        const images = reply.filter(part => part.type === 'image')
        const captions = reply.filter(part => typeof part === 'string')
        if (/单抽|武器|定轨|百连/.test(msg)) assert.equal(captions.length, 1, msg)
        if (/帮助|卡池|记录|欧皇榜/.test(msg)) assert.equal(captions.length, 0, msg)
        if (msg === '/祈愿定轨') {
          const choose = cmds.find(c => c === '/祈愿定轨测试武器')
          assert.ok(choose)
          p.pools.weapon.picked = '旧武器'
          p.pools.weapon.fate = 1
          const [prompt, choices] = await invoke(choose, group)
          assert.match(prompt, /60 秒/)
          const [cancelled] = await invoke(choices.data[0][1].action.data, group)
          assert.match(cancelled, /已取消/)
          assert.equal(p.pools.weapon.fate, 1)
          const [, again] = await invoke(choose, group)
          const [done, next] = await invoke(again.data[0][0].callback, group)
          assert.match(done, /已定轨/)
          assert.equal(p.pools.weapon.fate, 0)
          assert.equal(p.pools.weapon.picked, '测试武器')
          await invoke(next.data[0][0].action.data, group)
          assert.equal(p.pools.weapon.total, 11)
        }
        assert.equal(images.length, msg === '/祈愿百连' ? 10 : 1)
        for (const image of images) {
          assert.equal(image.type, 'image')
          const { format, width, height } = await sharp(image.file).metadata()
          assert.equal(format, 'jpeg')
          assert.ok(width > 400 && height > 300)
        }
        t.diagnostic((group ? '群聊' : '私聊') + msg + ' ' + images.length + ' 图 ' + cmds.length + ' 键')
      }
    }
    assert.deepEqual(errors, [])
  } finally {
    stopScheduler?.()
    if (renderer?.browser) {
      renderer.browser.removeAllListeners('disconnected')
      await renderer.browser.close()
    }
    for (const watcher of Object.values(Renderer?.watcher ?? {})) await watcher.close()
    process.chdir(cwd)
    delete globalThis.redis
    delete globalThis.logger
    delete globalThis.segment
  }
})
