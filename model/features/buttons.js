// 两个宿主共用指令。每行不超过八个字，按钮只带已注册的命令。
const pools = ['卡池', '/祈愿卡池']
const history = ['记录', '/祈愿记录']
const stats = ['统计', '/祈愿统计']
const help = ['帮助', '/祈愿帮助']
const ranking = ['排行', '/祈愿欧皇榜']
const five = ['五星', '/祈愿记录五星']
const suffix = { char1: '', char2: '池2', weapon: '武器', standard: '常驻' }

export function drawButtons(poolId, showRank = false) {
  const pool = suffix[poolId]
  if (poolId === 'weapon') return [
    [['单抽', '/祈愿单抽武器'], ['十连', '/祈愿十连武器'], pick],
    [pools, history, stats]
  ]
  return [
    [['单抽', '/祈愿单抽' + pool], ['十连', '/祈愿十连' + pool], history],
    [pools, stats, showRank ? ranking : help]
  ]
}

export function bannerButtons(list) {
  const choices = [
    ['char1', '池1十连'],
    ['char2', '池2十连'],
    ['weapon', '武器十连'],
    ['standard', '常驻十连']
  ]
    .filter(([id]) => list.some((b) => b.pool === id))
    .map(([id, label]) => [label, '/祈愿十连' + suffix[id]])
  const rows = []
  while (choices.length) rows.push(choices.splice(0, 2))
  rows.push(list.some((b) => b.pool === 'weapon') ? [['定轨', '/祈愿定轨'], history, help] : [history, help])
  return rows
}

export function recordButtons(isGroup, only5, page, pages) {
  const base = only5 ? '/祈愿记录五星' : '/祈愿记录'
  const nav = []
  if (page > 1) nav.push(['上一页', base + (page - 1)])
  nav.push(only5 ? ['全部', '/祈愿记录'] : five)
  if (page < pages) nav.push(['下一页', base + (page + 1)])
  return [nav, isGroup ? [stats, ranking, pools] : [stats, pools, help]]
}

export function menuButtons(mode, isGroup) {
  if (mode === 'help')
    return [
      [['单抽', '/祈愿单抽'], ['十连', '/祈愿十连'], pools],
      [history, stats, isGroup ? ranking : five]
    ]
  const navigation = [pools, help, ['十连', '/祈愿十连']]
  if (mode === 'rank') return [[history, five, stats], navigation]
  return [[history, five, ...(isGroup ? [ranking] : [])], navigation]
}

const pick = ['定轨', '/祈愿定轨']
const one = ['单抽', '/祈愿单抽']
const ten = ['十连', '/祈愿十连']
const weaponTen = ['武器十连', '/祈愿十连武器']

export const shortcuts = {
  exhausted: [[history, stats, ranking]],
  unavailable: [[pools, help]],
  start: [[one, ten, pools]],
  noGold: [[['全部记录', history[1]], ten]],
  noStats: [[one, ten]],
  privateRank: [[stats, history]],
  emptyRank: [[ten, stats]],
  synced: [[pools]],
  choose: [[pick, pools]],
  picked: [[['武器单抽', '/祈愿单抽武器'], weaponTen], [['重新定轨', pick[1]], pools]],
  receipt: [[history, stats, pools]]
}

// 名称来自当期 UP 表，绝不把用户输入直接作为指令。
export function weaponButtons(names) {
  const rows = []
  for (const name of names) {
    const label = name.length > 8 ? name.slice(0, 7) + '…' : name
    const last = rows.at(-1)
    if (!last || last.map(([s]) => s).join('').length + label.length > 8) rows.push([])
    rows.at(-1).push([label, '/祈愿定轨' + name])
  }
  return [...rows.slice(0, 4), [weaponTen, pools]]
}

export function availableButtons(rows, isGroup, exhausted) {
  const result = rows.map(row => row.filter(([, cmd]) => {
    if (!isGroup && cmd === ranking[1]) return false
    return !exhausted || !/^\/祈愿(?:单抽|十连|百连)/.test(cmd)
  })).filter(row => row.length)
  return result.length ? result : [[pools, help]]
}
