import plugin from '../model/plugin-base.js'
import { admin } from '../model/commands.js'
import * as handlers from '../model/features/admin/handlers.js'

export class gachaAdmin extends plugin {
  constructor() {
    super({ ...admin, rule: admin.rule.map(rule => ({ ...rule })) })
  }

  update(...args) {
    return handlers.update(...args)
  }

  forceUpdate(...args) {
    return handlers.forceUpdate(...args)
  }

  pluginUpdate(...args) {
    return handlers.pluginUpdate(...args)
  }

  changelog(...args) {
    return handlers.changelog(...args)
  }
}

export default gachaAdmin
export { replyGitLog } from '../model/features/admin/handlers.js'
