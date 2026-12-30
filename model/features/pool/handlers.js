import {
  bannerInfo,
  currentBanners,
  ensureFresh,
  getPool,
  leftText,
  POOLS,
  rangeText,
  refreshBanners
} from '../../wish/banner.js'
import { POOL_INIT } from '../../wish/gacha.js'
import { getPlayer, poolState, touch } from '../../wish/store.js'
import { SPLIT, buildBannerData } from '../../wish/format.js'
import { loadConfig } from '../../config.js'
import { TPL_BANNER } from '../../render.js'
import { replyCard } from '../../card.js'
import { bannerButtons } from '../buttons.js'

/** 当前卡池一览 */
export async function banner(e) {
  loadConfig()
  await ensureFresh()
  const list = Object.values(currentBanners()).sort((a, b) => (POOLS[a.pool]?.order || 9) - (POOLS[b.pool]?.order || 9))

  if (!list.length) {
    await e.reply('还没有卡池数据，让主人发「/祈愿卡池更新」刷新一下～')
    return true
  }

  const info = bannerInfo()

  const lines = [`🎋 当前卡池${info.version ? ` · 版本 ${info.version}` : ''}`, SPLIT]
  for (const b of list) {
    const label = POOLS[b.pool]?.short || b.pool
    const up =
      b.pool === 'weapon'
        ? (b.up5Weapon || []).map((w) => w.name).join(' / ')
        : b.pool === 'standard'
          ? '常驻角色与武器'
          : (b.up5 || []).map((c) => c.name).join(' / ')
    lines.push(`【${label}】${b.name || ''}`)
    lines.push(`UP：${up || '—'}`)
    if (!b.permanent) lines.push(`${rangeText(b)}（${leftText(b)}）`)
    if (b.pool !== 'standard' && b.up4?.length) lines.push(`四星：${b.up4.map((c) => c.name).join(' / ')}`)
    lines.push('')
  }

  lines.push(SPLIT)
  lines.push('抽卡：/祈愿、/祈愿单抽、/祈愿武器、/祈愿常驻')
  await replyCard(e, {
    template: TPL_BANNER,
    name: 'gw-banner',
    data: () => buildBannerData(list, info, leftText, rangeText),
    buttons: bannerButtons(list),
    fallback: lines.join('\n').trimEnd()
  })
  return true
}

/** 手动同步卡池与角色库（主人 / 群管） */
export async function update(e) {
  const role = e.sender?.role || e.member?.role
  if (!e.isMaster && role !== 'owner' && role !== 'admin') {
    await e.reply('刷新卡池需要主人或群管权限哦～')
    return true
  }

  const tip = await e.reply('正在同步卡池与角色数据，稍等…')
  const r = await refreshBanners()
  const info = bannerInfo()
  const lines = [
    r.ok ? '✅ 卡池已更新' : '⚠️ 卡池更新未完成',
    SPLIT,
    `版本：${info.version || '未知'}`,
    `卡池：${(r.pools || []).map((id) => POOLS[id]?.short || id).join('、') || '无变化'}`,
    r.meta
      ? `角色库：${r.meta.characters} 个｜武器库：${r.meta.weapons} 件（新增 ${r.meta.addedChar} / ${r.meta.addedWeapon}）`
      : '',
    r.errors?.length ? `问题：${r.errors.join('；')}` : ''
  ].filter(Boolean)

  try {
    if (tip && typeof e.group?.recallMsg === 'function') await e.group.recallMsg(tip.message_id)
  } catch {
    /* 撤回失败无所谓 */
  }
  await e.reply(lines.join('\n'))
  return true
}

/** 武器池定轨 */
export async function pick(e) {
  const banner = getPool('weapon')
  if (!banner) {
    await e.reply('还没有武器池数据，稍后再试～')
    return true
  }

  const name = String(e.msg || '')
    .replace(/^[/／#＃]?\s*(?:祈愿\s*)?定轨/, '')
    .trim()
  const upList = (banner.up5Weapon || []).map((w) => w.name)

  if (!name) {
    await e.reply(
      [
        `「${banner.name || '神铸赋形'}」可定轨武器：${upList.join(' / ')}`,
        '',
        `用法：/祈愿定轨${upList[0] || '武器名'}`
      ].join('\n')
    )
    return true
  }

  const hit = upList.find((n) => n === name)
  const matches = hit ? [hit] : upList.filter((n) => n.includes(name))
  if (matches.length > 1) {
    await e.reply('匹配到多把武器，请使用完整指令：\n' + matches.map((n) => '/祈愿定轨' + n).join('\n'))
    return true
  }
  if (!matches.length) {
    await e.reply(`本期武器池没有「${name}」，可选：${upList.join(' / ')}`)
    return true
  }

  const player = getPlayer(e.group_id, e.user_id)
  const state = poolState(player, 'weapon', POOL_INIT.weapon)
  state.picked = matches[0]
  state.fate = 0
  touch()
  await e.reply(`🎯 已定轨「${state.picked}」\n定轨值 0/2，抽到非定轨五星时累计，满 2 后必出`)
  return true
}
