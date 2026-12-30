import plugin from '../model/plugin-base.js'
import { help } from '../model/commands.js'
import * as handlers from '../model/features/help/handlers.js'

export class gachaHelp extends plugin {
  constructor() {
    super({ ...help, rule: help.rule.map(rule => ({ ...rule })) })
  }

  help(...args) {
    return handlers.help(...args)
  }

  helpText(...args) {
    return handlers.helpText(...args)
  }
}

export default gachaHelp
