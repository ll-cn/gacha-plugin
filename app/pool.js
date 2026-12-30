import plugin from '../model/plugin-base.js'
import { pool } from '../model/commands.js'
import * as handlers from '../model/features/pool/handlers.js'

export class genshinGachaPool extends plugin {
  constructor() {
    super({ ...pool, rule: pool.rule.map(rule => ({ ...rule })) })
  }

  banner(...args) {
    return handlers.banner(...args)
  }

  update(...args) {
    return handlers.update(...args)
  }

  pick(...args) {
    return handlers.pick(...args)
  }
}

export default genshinGachaPool
