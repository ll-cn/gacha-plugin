import { randomUUID } from 'node:crypto'
import { currentBanners, ensureFresh, getPool, leftText, rangeText } from '../../wish/banner.js'
import { POOL_INIT } from '../../wish/gacha.js'
import { getPlayer, poolState, touch } from '../../wish/store.js'
import { buildBannerData } from '../../wish/format.js'
import { loadConfig } from '../../config.js'
import { TPL_PATH } from '../../render.js'
import { replyCard, replyText } from '../../card.js'
import { weaponButtons, shortcuts } from '../buttons.js'

// 玩家对象按会话和用户隔离，每人只保留最新的一次确认，不写入抽卡存档。
const pending = new WeakMap()

export async function pick(e) {
  loadConfig()
  await ensureFresh()
  // 与武器抽卡共享历史池回退，切换来源会使旧确认失效。
  const current = currentBanners().weapon
  const banner = current || getPool('weapon')
  const source = current ? '本期' : '历史池'
  const weapons = (banner?.up5Weapon || []).filter(w => w.name && !/[/／#＃\r\n]/.test(w.name))
  const names = [...new Set(weapons.map(w => w.name))]
  if (!names.length) {
    await replyText(e, '还没有可用的武器池数据，稍后再试～', shortcuts.unavailable)
    return true
  }

  const player = getPlayer(e.group_id, e.user_id)
  const { picked = '', fate = 0, total = 0 } = player.pools.weapon || {}
  const name = String(e.msg || '').replace(/^[/／#＃]?\s*(?:祈愿\s*)?定轨/, '').trim()
  if (!name) {
    const active = names.includes(picked) ? picked : ''
    const status = active ? '已定轨「' + picked + '」' : '尚未定轨'
    await replyCard(e, {
      template: TPL_PATH,
      name: 'gw-path',
      data: async () => {
        const data = await buildBannerData([{ ...banner, pool: 'weapon', up5Weapon: weapons, up4Weapon: [] }], {}, leftText, rangeText)
        return { title: banner.name || '神铸赋形', source, weapons: data.pools[0].items, picked: active, fate }
      },
      caption: '请选择' + source + '五星武器。\n切换目标会清空已有定轨值。',
      noButtonCaption: '发送「/祈愿定轨武器名」选择目标。\n切换目标会清空已有定轨值。',
      buttons: weaponButtons(names),
      fallback: [status + ' · 定轨值 ' + fate + '/2', source + '可选武器', ...names.map(n => '/祈愿定轨' + n)].join('\n')
    })
    return true
  }

  const snapshot = JSON.stringify([source, banner.name, banner.startTs, banner.endTs, names, picked, fate, total])
  const action = name.match(/^(确认|取消)\s*([a-f0-9]{12})$/i)
  let target
  if (action) {
    const choice = pending.get(player)
    if (!choice || choice.token !== action[2] || choice.expires <= Date.now() || choice.snapshot !== snapshot) {
      await replyText(e, '这次确认已失效或不属于你，请重新选择定轨武器。', shortcuts.choose)
      return true
    }
    pending.delete(player)
    if (action[1] === '取消') {
      await replyText(e, '已取消切换，原有定轨值已保留。', shortcuts.choose)
      return true
    }
    target = choice.target
  } else {
    const matches = names.includes(name) ? [name] : names.filter(n => n.includes(name))
    if (!matches.length) {
      await replyText(e, source + '没有「' + name + '」，可选：' + names.join(' / '), shortcuts.choose)
      return true
    }
    if (matches.length > 1) {
      await replyText(e, '匹配到多把武器，请使用完整指令：\n' + matches.map(n => '/祈愿定轨' + n).join('\n'), weaponButtons(matches))
      return true
    }
    target = matches[0]
    pending.delete(player)
    if (target === picked) {
      await replyText(e, '已经定轨「' + target + '」，定轨值保持 ' + fate + '/2。', shortcuts.picked)
      return true
    }
    if (fate > 0) {
      const token = randomUUID().slice(-12)
      pending.set(player, { target, token, snapshot, expires: Date.now() + 60000 })
      const confirm = '/祈愿定轨确认' + token
      const cancel = '/祈愿定轨取消' + token
      await replyText(e, (current ? '' : '历史池 · ') + '切换为「' + target + '」将清空现有 ' + fate + ' 点定轨值。\n请在 60 秒内确认，超时保留原进度。', [
        [['确认切换', confirm], ['取消', cancel]]
      ], '确认请发送 ' + confirm + '\n取消请发送 ' + cancel)
      return true
    }
  }

  const state = poolState(player, 'weapon', POOL_INIT.weapon)
  state.picked = target
  state.fate = 0
  touch()
  await replyText(e, (current ? '🎯 ' : '🎯 历史池 · ') + '已定轨「' + target + '」\n定轨值 0/2，满 2 点后下一件五星必为定轨武器。', shortcuts.picked)
  return true
}
