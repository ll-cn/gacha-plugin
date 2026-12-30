import { PLUGIN_NAME } from './version.js'

// 两个宿主共用命令、别名和优先级。
export const help = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '抽卡插件的帮助（图片版）',
  event: 'message',
  priority: 5,
  rule: [{ reg: /^[#＃/／]?\s*(模拟抽卡|抽卡插件)(帮助|说明|help)(?=$|[\s])/i, fnc: 'help' }]
})

export const admin = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '抽卡插件的更新与日志',
  event: 'message',
  priority: 5,
  rule: [
    { reg: /^[#＃/／]?\s*抽卡插件(更新日志|更新说明|changelog)(?=$|[\s])/i, fnc: 'changelog' },
    { reg: /^[#＃/／]?\s*抽卡插件强制更新(?=$|[\s])/i, fnc: 'forceUpdate' },
    { reg: /^[#＃/／]?\s*抽卡插件(更新|升级|update)(?=$|[\s])/i, fnc: 'update' }
  ]
})

export const record = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '模拟抽卡的抽卡记录、出金统计与群内排行',
  event: 'message',
  priority: 8,
  rule: [
    { reg: /^[#＃]?模拟抽卡统计/, fnc: 'stat' },
    { reg: /^[#＃]?模拟抽卡(记录|历史)/, fnc: 'record' },
    { reg: /^[#＃]?欧皇榜/, fnc: 'rank' }
  ]
})

export const pool = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '模拟抽卡的卡池一览、武器定轨与卡池同步',
  event: 'message',
  priority: 10,
  rule: [
    { reg: /^[#＃]?卡池(更新|刷新|同步)/, fnc: 'update' },
    { reg: /^[#＃]?卡池(列表|一览)?/, fnc: 'banner' },
    { reg: /^[#＃]?定轨/, fnc: 'pick' }
  ]
})

export const gacha = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '原神模拟抽卡，卡池自动跟随版本更新',
  event: 'message',
  priority: 10,
  rule: [
    { reg: /^[#＃]?(抽卡)?百连/, fnc: 'hundred' },
    { reg: /^[#＃]?单抽(?!插件)/, fnc: 'one' },
    { reg: /^[#＃]?(抽卡|十连|抽一次|来一发|来十连)(?!插件|帮助|说明|help|百连|记录|历史|统计)/, fnc: 'ten' }
  ]
})
