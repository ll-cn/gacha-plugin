import { mkdtempSync, cpSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after } from 'node:test'

export const banners = Object.fromEntries(
  ['char1', 'char2', 'weapon', 'standard'].map((pool) => [
    pool,
    {
      pool,
      name: pool,
      permanent: pool === 'standard',
      up5: [{ name: '测试角色' }],
      up5Weapon: [{ name: '测试武器' }],
      up4: [],
      up4Weapon: []
    }
  ])
)

// 只复制运行代码，绝不从工作区读写玩家档案、配置或历史缓存。
export function sandbox() {
  const host = mkdtempSync(join(process.cwd(), 'node_modules/.gacha-test-'))
  const root = join(host, 'plugins', 'gacha-plugin')
  mkdirSync(root, { recursive: true })
  after(() => rmSync(host, { recursive: true, force: true }))
  for (const file of ['index.js', 'app', 'lib', 'model', 'resources', 'package.json']) {
    cpSync(file, join(root, file), { recursive: true })
  }
  mkdirSync(join(root, 'data/wish'), { recursive: true })
  mkdirSync(join(root, 'config'))
  const save = (file, value) =>
    writeFileSync(join(root, file), typeof value === 'string' ? value : JSON.stringify(value))
  save('data/wish/banners.json', { updated: Date.now(), banners, history: [] })
  save('config/config.yaml', 'configVersion: 1\ntextOnly: true\nrecallNoGold: 0\n')
  return { root, save, load: (file) => import(pathToFileURL(join(root, file))) }
}
