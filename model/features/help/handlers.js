import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG, loadConfig } from '../../config.js'
import { RES_DIR, TPL_HELP } from '../../render.js'
import { replyCard } from '../../card.js'
import { menuButtons } from '../buttons.js'
import { versionLine } from '../../version.js'

// 复用 alemonjs-mhy 原神旅行手册素材。两端的截图页面目录不同，内嵌图片避免相对路径失效。
const images = new Map()
function artwork(file) {
  if (!images.has(file)) {
    try {
      const bytes = readFileSync(join(RES_DIR, 'help', file))
      const type = file.endsWith('.webp') ? 'webp' : 'png'
      images.set(file, `data:image/${type};base64,${bytes.toString('base64')}`)
    } catch {
      return ''
    }
  }
  return images.get(file)
}

/** 抽卡帮助 */

export async function help(e) {
  loadConfig()

  const data = {
    background: artwork('bg-gs.webp'),
    logo: artwork('原神.png'),
    dailyText: CONFIG.dailyLimit > 0 ? `每天 ${CONFIG.dailyLimit} 次` : '抽卡次数不限',
    refreshText: CONFIG.refreshMinutes > 0 ? `卡池每 ${CONFIG.refreshMinutes} 分钟同步` : '卡池按需同步',
    recallText: CONFIG.recallNoGold > 0 ? `没出金 ${CONFIG.recallNoGold} 秒后撤回` : '结果不自动撤回',
    groups: [
      {
        name: '抽卡',
        cls: 'wish',
        items: [
          { icon: artwork('纠缠之缘.png'), cmd: '/祈愿、/祈愿十连', desc: '默认角色池十连' },
          { icon: artwork('原石.png'), cmd: '/祈愿单抽', desc: '角色池单抽' },
          { icon: artwork('weapon.png'), cmd: '/祈愿武器', desc: '武器池十连，可用 /祈愿定轨' },
          { icon: artwork('刻晴.png'), cmd: '/祈愿常驻', desc: '常驻池十连' },
          { icon: artwork('team.png'), cmd: '/祈愿池2', desc: '当期第二个角色池' },
          { icon: artwork('星辉.png'), cmd: '/祈愿百连', desc: '一次 100 抽（主人开启后可用）' }
        ]
      },
      {
        name: '卡池与定轨',
        cls: 'dps',
        items: [
          { icon: artwork('role.png'), cmd: '/祈愿卡池', desc: '当期四个卡池一览' },
          { icon: artwork('weapon.png'), cmd: '/祈愿定轨苍耀', desc: '换成当期武器名，重新定轨清零' },
          { icon: artwork('paimon.png'), cmd: '/祈愿卡池更新', desc: '手动同步卡池（主人 / 群管）' }
        ]
      },
      {
        name: '记录与统计',
        cls: 'record',
        items: [
          { icon: artwork('记录.png'), cmd: '/祈愿记录', desc: '抽卡记录，可带页码翻页' },
          { icon: artwork('星辉.png'), cmd: '/祈愿记录五星', desc: '只看五星' },
          { icon: artwork('统计.png'), cmd: '/祈愿统计', desc: '出金率 / 平均抽数 / 各池垫抽' },
          { icon: artwork('史莱姆.png'), cmd: '/祈愿欧皇榜', desc: '满 20 抽且出过五星可上榜' }
        ]
      },
      {
        name: '主人维护',
        cls: 'admin',
        items: [
          { icon: artwork('wiki.png'), cmd: '/祈愿插件更新', desc: '从 GitHub 更新插件（仅主人）' },
          { icon: artwork('paimon.png'), cmd: '/祈愿插件强制更新', desc: '仅主人使用，会丢弃本地改动' },
          { icon: artwork('ledger.png'), cmd: '/祈愿插件更新日志', desc: '查看版本提交记录' }
        ]
      }
    ]
  }
  await replyCard(e, {
    template: TPL_HELP,
    name: 'gacha-help',
    data,
    buttons: menuButtons('help', e.isGroup),
    fallback: helpText()
  })
  return true
}

export function helpText() {
  return [
    '【模拟抽卡】卡池自动跟随官方公告',
    '━━━━━━━━━━━━━━',
    '/祈愿、/祈愿十连  角色池十连',
    '/祈愿单抽  角色池单抽',
    '/祈愿武器、/祈愿常驻  武器池 / 常驻池十连',
    '/祈愿池2  当期第二个角色池',
    '/祈愿卡池  当期四个卡池一览',
    '/祈愿定轨  查看可选武器',
    '/祈愿定轨苍耀  武器池定轨（直接接武器名）',
    '/祈愿百连  一次 100 抽（主人开启后可用）',
    '/祈愿卡池更新  同步卡池（主人 / 群管）',
    '━━━━━━━━━━━━━━',
    '/祈愿记录  四星及以上，可带页码',
    '/祈愿记录五星  只看五星，可带页码',
    '/祈愿统计  出金率与各池垫抽',
    '/祈愿欧皇榜  群内出金排行',
    '━━━━━━━━━━━━━━',
    '/祈愿插件更新  更新插件（仅主人）',
    '/祈愿插件强制更新  丢弃本地改动（仅主人）',
    '/祈愿插件更新日志  查看版本提交记录',
    '━━━━━━━━━━━━━━',
    versionLine()
  ].join('\n')
}
