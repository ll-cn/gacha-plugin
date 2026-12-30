import { CONFIG } from './config.js'
import { PLUGIN_NAME } from './version.js'

// 注册时决定是否接受短指令，避免禁用时仍抢占其他插件的消息。
function command(body, legacy) {
  const source = CONFIG.legacyCommands && legacy ? body.source + '|' + legacy.source : body.source
  // 不把跨行的聊天内容拼成一条抽卡或管理指令。
  return new RegExp('^(?!.*[\\r\\n\\u2028\\u2029])[/／#＃]?\\s*(?:' + source + ')\\s*$', 'i')
}

const poolSuffix = /(?:\s*(?:(?:武器池?|神铸|抽武器)(?:\s*定轨.*)?|常驻池?|奔行|标准|(?:角色|卡)?池[12]|角色池?|一池|二池|第二个))?/
function drawCommand(action, legacy) {
  const wish = new RegExp('祈愿' + action.source + poolSuffix.source)
  return command(wish, new RegExp(legacy.source + poolSuffix.source))
}

// 两个宿主共用命令、别名和优先级。
export const help = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '抽卡插件的帮助（图片版）',
  event: 'message',
  priority: 5,
  rule: [{ reg: command(/(?:祈愿|模拟抽卡|抽卡插件)\s*(?:帮助|说明|help)/), fnc: 'help' }]
})

export const admin = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '抽卡插件的更新与日志',
  event: 'message',
  priority: 5,
  rule: [
    { reg: command(/(?:祈愿|抽卡)插件(?:更新日志|更新说明|changelog)/), fnc: 'changelog' },
    { reg: command(/(?:祈愿|抽卡)插件强制更新/), fnc: 'forceUpdate' },
    { reg: command(/(?:祈愿|抽卡)插件(?:更新|升级|update)/), fnc: 'update' }
  ]
})

export const record = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '模拟抽卡的抽卡记录、出金统计与群内排行',
  event: 'message',
  priority: 8,
  rule: [
    { reg: command(/(?:祈愿|模拟抽卡)\s*统计/), fnc: 'stat' },
    { reg: command(/(?:祈愿|模拟抽卡)\s*(?:记录|历史)\s*(?:(?:五星|5星|金)\s*\d*|\d+\s*(?:五星|5星|金)?)?/), fnc: 'record' },
    { reg: command(/祈愿\s*欧皇榜/, /欧皇榜/), fnc: 'rank' }
  ]
})

export const pool = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '模拟抽卡的卡池一览、武器定轨与卡池同步',
  event: 'message',
  priority: 10,
  rule: [
    { reg: command(/祈愿\s*(?:卡池(?:更新|刷新|同步)|更新卡池)/, /卡池(?:更新|刷新|同步)/), fnc: 'update' },
    { reg: command(/祈愿\s*卡池(?:列表|一览)?/, /卡池(?:列表|一览)?/), fnc: 'banner' },
    { reg: command(/祈愿\s*定轨[^/／#＃\r\n]*/, /定轨[^/／#＃\r\n]*/), fnc: 'pick' }
  ]
})

export const gacha = /** @type {const} */ ({
  name: PLUGIN_NAME,
  dsc: '原神模拟抽卡，卡池自动跟随版本更新',
  event: 'message',
  priority: 10,
  rule: [
    { reg: drawCommand(/\s*百连/, /(?:抽卡)?百连/), fnc: 'hundred' },
    { reg: drawCommand(/\s*单抽/, /单抽/), fnc: 'one' },
    { reg: drawCommand(/(?:\s*十连)?/, /(?:抽卡|十连|抽一次|来一发|来十连)/), fnc: 'ten' }
  ]
})
