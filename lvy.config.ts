import { defineConfig } from 'lvyjs'

// 两端使用同一份模型，保持资源、配置及存档相对于 model/ 的路径。
export default defineConfig({
  build: {
    tsdown: { deps: { neverBundle: [/^(?:\.\.\/)+model\//] } }
  }
})
