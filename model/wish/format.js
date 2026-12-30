import { POOLS } from './banner.js'
import { iconMap } from './icon.js'
import { faceOf, gachaArtOf, splashOf, weaponIconOf } from './miao.js'

export const SPLIT = '━━━━━━━━━━━━━━'

/** 元素配色（结果卡底部的小圆点） */
const ELEMENT_COLOR = {
  火: '#ff7a52',
  水: '#4fc3f7',
  风: '#63d6b0',
  雷: '#b98cff',
  草: '#8fd14f',
  冰: '#8fe3ff',
  岩: '#f0b03c'
}

/** 指令里认的池子写法 → 池 id */
const POOL_WORDS = [
  [/^(武器|武器池|神铸|抽武器)/, 'weapon'],
  [/^(常驻|常驻池|奔行|标准)/, 'standard'],
  [/^(池2|角色池2|卡池2|二池|第二个)/, 'char2'],
  [/^(角色|角色池|池1|卡池1|一池)/, 'char1']
]

/** 北京时间日期 */
export function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  const p = n => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

/** 完整时间（北京时间） */
export function fullTime(ts) {
  const d = new Date(ts + 8 * 3600 * 1000)
  const p = n => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

/** 简短时间（北京时间） */
export function shortTime(ts) {
  const d = new Date(ts + 8 * 3600 * 1000)
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

/** 从指令里解析池子与附加参数 */
export function parseArgs(msg) {
  const text = String(msg || '').replace(/^[/／#＃]?\s*/, '')
  const rest = text.replace(/^(?:祈愿\s*(?:单抽|十连|百连)?|抽卡百连|百连|抽卡|十连|单抽|抽一次|来一发|来十连)/, '').trim()
  let poolId = 'char1'
  for (const [re, id] of POOL_WORDS) {
    if (re.test(rest)) {
      poolId = id
      break
    }
  }
  return { rest, poolId }
}

/** 「虚实临渡」角色池 这样的标题 */
export function poolLabel(poolId, banner) {
  const meta = POOLS[poolId] || POOLS.char1
  const name = banner?.name ? `「${banner.name}」` : ''
  return `${name}${meta.short}`
}

/** 当前保底状态文案 */
export function pityText(poolId, state) {
  const list = []
  if (poolId === 'weapon') {
    const fate = Number(state.fate) || 0
    list.push(state.picked ? `定轨 ${state.picked}` : '未定轨')
    if (fate > 0) list.push(`定轨值 ${fate}/2`)
  } else if (poolId !== 'standard' && state.g5) {
    list.push('大保底')
  }
  list.push(`已垫 ${Number(state.p5) || 0} 抽`)
  return list.join(' · ')
}

/** 抽卡结果的纯文本版（出图失败或 textOnly 时用） */
export function textResult(items, ctx) {
  const lines = [`🎴 ${ctx.head} · ${items.length === 1 ? '单抽' : `${items.length} 连`}`, SPLIT]

  // 百连这种超长列表只逐条列四星以上，三星折成一行数量
  if (items.length > 20) {
    for (const item of items.filter(i => i.rank >= 4)) {
      const tag = item.isUp ? ' (UP)' : ''
      const el = item.element ? ` ${item.element}` : ''
      lines.push(`${'★'.repeat(item.rank)} ${item.name}${el}${tag}${item.rank === 5 ? ` · 第 ${item.pity} 抽` : ''}`)
    }
    const r3 = items.filter(i => i.rank < 4)
    if (r3.length) {
      const cnt = {}
      for (const i of r3) cnt[i.name] = (cnt[i.name] || 0) + 1
      const names = Object.entries(cnt).map(([n, c]) => (c > 1 ? `${n}×${c}` : n))
      lines.push(`★★★ 三星 ${r3.length} 件：${names.join('、')}`)
    }
  } else {
    for (const item of items) {
      const star = '★'.repeat(item.rank)
      if (item.rank >= 4) {
        const tag = item.isUp ? ' (UP)' : ''
        const el = item.element ? ` ${item.element}` : ''
        lines.push(`${star} ${item.name}${el}${tag}${item.rank === 5 ? ` · 第 ${item.pity} 抽` : ''}`)
      } else {
        lines.push(`${star} ${item.name}`)
      }
    }
  }

  lines.push(SPLIT)
  if (ctx.pity) lines.push(ctx.pity)
  if (ctx.hint) lines.push(ctx.hint)
  return lines.join('\n')
}

/** 本地图库里的图（角色头像 / 武器图标），没有返回空串 */
function localPic(item) {
  return item.element ? faceOf(item.name) : weaponIconOf(item.name)
}

/** 抽卡结果卡用的图：角色用竖版立绘，武器用图标 */
function cardPic(item) {
  if (!item.element) return weaponIconOf(item.name)
  return gachaArtOf(item.name) || faceOf(item.name)
}

/** 本地取不到的才联网补图标，返回 { icon: src } */
async function remoteIcons(items, pick = localPic) {
  const missing = items.filter(i => !pick(i)).map(i => i.icon)
  return missing.length ? iconMap(missing) : {}
}

/** 抽卡结果转卡片数据（图标先落地成 file:// 再交给模板） */
export async function buildCardData(items, ctx) {
  const icons = await remoteIcons(items, cardPic)
  const cards = items.map(i => {
    const local = cardPic(i)
    return {
      name: i.name,
      rank: i.rank,
      isUp: !!i.isUp,
      element: i.element || '',
      elColor: ELEMENT_COLOR[i.element] || '',
      type: i.type || '',
      star: '★'.repeat(i.rank),
      pity: i.rank === 5 ? i.pity : 0,
      src: local || icons[i.icon] || '',
      splash: i.element ? splashOf(i.name) : '',
      local: Boolean(local)
    }
  })

  // 每十连一行，行内的五星跟在行后单独登场
  const rows = []
  for (let i = 0; i < cards.length; i += 10) {
    const items = cards.slice(i, i + 10)
    rows.push({ items, splash: items.find(c => c.rank === 5 && c.splash) || null })
  }

  return {
    title: ctx.title,
    poolLabel: ctx.head,
    drawLabel: ctx.drawLabel || '',
    upText: ctx.upText,
    rangeText: ctx.rangeText,
    pity: ctx.pity,
    uid: ctx.uid || '',
    total: cards.length,
    rows,
    single: cards.length === 1 ? cards[0] : null,
    items: cards
  }
}

/** 卡池一览里每个池子要展示的名单：常驻只列五星，其余按 5★ + 4★ 排 */
function bannerUps(b) {
  if (b.pool === 'standard') return b.up5 || []
  if (b.pool === 'weapon') return [...(b.up5Weapon || []), ...(b.up4Weapon || [])]
  return [...(b.up5 || []), ...(b.up4 || [])]
}

/** 卡池一览卡片数据 */
export async function buildBannerData(list, info, leftText, rangeText) {
  const upList = list.flatMap(b => bannerUps(b))
  const icons = await remoteIcons(upList)

  return {
    version: info.version || '',
    updatedText: info.updated ? `更新于 ${fullTime(info.updated)}` : '尚未同步',
    pools: list.map(b => {
      const upRaw = bannerUps(b)
      const limit = b.pool === 'standard' ? 3 : 4
      return {
        cls: b.pool === 'weapon' ? 'weapon' : b.pool === 'standard' ? 'standard' : '',
        label: POOLS[b.pool]?.short || b.pool,
        short: '',
        name: b.name || '',
        leftText: b.permanent ? '长期开放' : leftText(b),
        timeText: b.permanent ? '常驻角色与武器均可获取，无 UP' : `${rangeText(b)}（${leftText(b)}）`,
        more: Math.max(0, upRaw.length - limit),
        items: upRaw.slice(0, limit).map(x => {
          const local = localPic(x)
          return {
            name: x.name,
            rank: x.rank || 5,
            element: x.element || x.type || '',
            src: local || icons[x.icon] || '',
            local: Boolean(local)
          }
        })
      }
    })
  }
}
