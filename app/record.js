import plugin from '../model/plugin-base.js'
import { record } from '../model/commands.js'
import * as handlers from '../model/features/record/handlers.js'

export class genshinGachaRecord extends plugin {
  constructor() {
    super({ ...record, rule: record.rule.map(rule => ({ ...rule })) })
  }

  record(...args) {
    return handlers.record(...args)
  }

  stat(...args) {
    return handlers.stat(...args)
  }

  rank(...args) {
    return handlers.rank(...args)
  }
}

export default genshinGachaRecord
