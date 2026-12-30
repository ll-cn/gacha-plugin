import {
  bannerInfo,
  currentBanners,
  ensureFresh,
  leftText,
  POOLS,
  rangeText,
  refreshBanners
} from '../../wish/banner.js'
export { pick } from './path.js'
import { SPLIT, buildBannerData } from '../../wish/format.js'
import { loadConfig } from '../../config.js'
import { TPL_BANNER } from '../../render.js'
import { replyCard, replyText } from '../../card.js'
import { bannerButtons, shortcuts } from '../buttons.js'

/** 当前卡池一览 */
export async function banner(e) {
  loadConfig()
  await ensureFresh()
  const list = Object.values(currentBanners()).sort((a, b) => (POOLS[a.pool]?.order || 9) - (POOLS[b.pool]?.order || 9))

  if (!list.length) {
    await replyText(e, '还没有卡池数据，让主人发「/祈愿卡池更新」刷新一下～', shortcuts.unavailable)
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
  loadConfig()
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
  await replyText(e, lines.join('\n'), shortcuts.synced)
  return true
}
