import { defineChildren } from 'alemonjs'
import response from './router'
import { lifecycle } from './app/lifecycle'

export default defineChildren({
  register() {
    return { response }
  },
  ...lifecycle
})
