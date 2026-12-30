// 只读本次结算快照。多金时，下一次保底以最后一次出金后的状态为准。
export function drawCaption({ items, poolId, state, previousFate = 0, remaining }, showPity = true) {
  const gold = items.filter(item => item.rank === 5)
  const lines = []
  const weapon = poolId === 'weapon'
  const featured = poolId !== 'standard'
  if (items.length > 10) {
    const purple = items.filter(item => item.rank === 4).length
    const up = gold.filter(item => item.isUp).length
    lines.push('✦ 五星 ' + gold.length + ' 件 · 四星 ' + purple + ' 件' + (featured ? ' · 五星 UP ' + up + ' 件' : ''))
  } else if (!gold.length) {
    lines.push('✦ 星光正在汇聚，期待下一次相遇。')
  } else if (gold.length > 1) {
    lines.push(gold.length === 2 ? '✨ 双星降临，一次祈愿收获两道金光！' : '✨ 群星闪耀，一次祈愿收获 ' + gold.length + ' 道金光！')
  } else if (weapon && state.picked === gold[0].name) {
    lines.push('✨ 心愿达成，拿到了定轨武器！')
  } else if (gold[0].pity > 0 && gold[0].pity <= 30) {
    lines.push('✨ 金色流星提前到来了！')
  } else if (featured && gold[0].isUp) {
    lines.push('✨ 金色流星划过天际，心愿达成！')
  } else {
    lines.push(featured ? '🌠 这次相遇有些意外。' : '✨ 金色流星划过天际！')
  }

  if (weapon) {
    if (!state.picked) lines.push('可用「/祈愿定轨」选择心仪的武器。')
    else if (showPity) {
      const delta = (state.fate || 0) - previousFate
      if ((items.length > 10 || gold.length > 1) && gold.some(x => x.name === state.picked)) lines.push('本次获得了定轨武器。')
      if (delta > 0) lines.push('定轨值增加了 ' + delta + ' 点。')
      if (state.fate >= 2) lines.push('下一件五星武器必为定轨武器。')
    }
  } else if (showPity && featured && gold.length && state.g5) {
    lines.push('此池下一位五星角色必为当期 UP。')
  }
  if (remaining != null) lines.push(remaining ? '今日剩余 ' + remaining + ' 次祈愿机会' : '今日祈愿机会已用完，明天再来吧。')
  return lines.join('\n')
}
