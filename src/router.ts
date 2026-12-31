import { Router, useEvent } from 'alemonjs'
import { createContext } from './event'
import { admin, gacha, help, pool, record } from '../model/commands.js'

const router = Router.create()
const events = ['message.create', 'private.message.create'] as const
type Handler = (event: ReturnType<typeof createContext>) => Promise<unknown>

// 只接受半角斜杠前缀，保留紧接参数的写法，按优先级注册正则路由。
function register<K extends string>(
  commands: { rule: readonly { reg: RegExp; fnc: K }[] },
  load: () => Promise<Record<K, Handler>>
) {
  for (const { reg, fnc } of commands.rule) {
    router.res({ events: [...events], regular: reg }, async () => {
      const handler = (await load())[fnc]
      return {
        default: async () => {
          const [ref] = useEvent({ selects: [...events] })
          await handler(createContext(ref.current))
        }
      }
    })
  }
}

register(help, () => import('../model/features/help/handlers.js'))
register(admin, () => import('../model/features/admin/handlers.js'))
register(record, () => import('../model/features/record/handlers.js'))
register(pool, () => import('../model/features/pool/handlers.js'))
register(gacha, () => import('../model/features/gacha/handlers.js'))

export default router.define
