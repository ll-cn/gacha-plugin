import { cancelRecalls } from '../../model/send.js'
import { registerRenderTarget } from '../../model/render.js'
import { renderTemplate } from '../render'
import { startScheduler, stopScheduler } from '../../model/wish/banner.js'
import { flush } from '../../model/wish/store.js'
import { loadConfig } from '../../model/config.js'

let unregister: (() => void) | undefined

export const lifecycle = {
  onCreated() {
    if (unregister) return
    loadConfig()
    unregister = registerRenderTarget('alemon-browser', renderTemplate)
    startScheduler()
  },
  onDispose() {
    stopScheduler()
    cancelRecalls()
    flush()
    unregister?.()
    unregister = undefined
  }
}
