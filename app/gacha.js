import plugin from '../model/plugin-base.js'
import { gacha } from '../model/commands.js'
import * as handlers from '../model/features/gacha/handlers.js'

export class genshinGacha extends plugin {
  constructor() {
    super({ ...gacha, rule: gacha.rule.map(rule => ({ ...rule })) })
  }

  one(...args) {
    return handlers.one(...args)
  }

  ten(...args) {
    return handlers.ten(...args)
  }

  hundred(...args) {
    return handlers.hundred(...args)
  }

  draw(...args) {
    return handlers.draw(...args)
  }
}

export default genshinGacha
