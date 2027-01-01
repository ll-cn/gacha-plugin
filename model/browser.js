import { imageSizeFromFile } from 'image-size/fromFile'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const execFileAsync = promisify(execFile)
const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const TMP = path.join(ROOT, 'data', 'tmp')

/** 展开「目录下的子目录 + 尾路径」形式的候选（puppeteer / playwright 的缓存结构） */
function expandCandidates(base, tail) {
  const out = []
  try {
    for (const name of fs.readdirSync(base)) {
      const p = path.join(base, name, tail)
      try {
        if (fs.existsSync(p)) out.push(p)
      } catch {
        /* 忽略单个条目 */
      }
    }
  } catch {
    /* 目录不存在 */
  }
  return out
}

/** 按优先级列出所有可能的浏览器（显式指定的排最前，环境自带的残缺 Chromium 排最后） */
function browserCandidates() {
  const out = []
  const push = p => {
    try {
      if (p && fs.existsSync(p) && !out.includes(p)) out.push(p)
    } catch {
      /* 忽略 */
    }
  }

  // 只用用户显式指定的 GACHA_CHROME，其它环境变量容易被指向残缺的浏览器
  push(process.env.GACHA_CHROME)

  const home = process.env.USERPROFILE || process.env.HOME || ''
  const cacheDir = process.env.PUPPETEER_CACHE_DIR || path.join(home, '.cache', 'puppeteer')
  const playwrightDir = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(home, '.cache', 'ms-playwright')

  const system =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          path.join(home, 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          path.join(home, 'AppData', 'Local', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium'
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/usr/lib/chromium/chromium',
            '/opt/google/chrome/chrome',
            '/snap/bin/chromium',
            '/usr/bin/microsoft-edge'
          ]

  for (const p of system) push(p)

  // puppeteer / playwright 自己下载的浏览器
  for (const p of [
    ...expandCandidates(path.join(cacheDir, 'chrome'), path.join('chrome-linux64', 'chrome')),
    ...expandCandidates(path.join(cacheDir, 'chrome-headless-shell'), path.join('chrome-headless-shell-linux64', 'chrome-headless-shell')),
    ...expandCandidates(playwrightDir, path.join('chrome-linux', 'chrome'))
  ]) {
    push(p)
  }

  // 兜底：环境变量里的（容器自带的 Chromium 常因 NSS 库版本冲突而崩溃，放最后）
  push(process.env.PUPPETEER_EXECUTABLE_PATH)
  push(process.env.CHROME_PATH)

  return out
}

/** 已经确认可用的浏览器；失败过的记下来，下次不再浪费时间 */
let goodBrowser = null
const badBrowsers = new Set()

/** Linux 下的系统库目录（浏览器自带旧版 NSS 时用它覆盖） */
function systemLibDirs() {
  if (process.platform !== 'linux') return null
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64'
  const dirs = [`/usr/lib/${arch}-linux-gnu`, `/lib/${arch}-linux-gnu`, '/usr/lib', '/lib']
  const exist = dirs.filter(d => {
    try {
      return fs.existsSync(d)
    } catch {
      return false
    }
  })
  return exist.length ? exist.join(':') : null
}

async function runBrowser(exe, args, env) {
  await execFileAsync(exe, args, { timeout: 60000, windowsHide: true, ...(env ? { env } : {}) })
}

/** 使用整页截图，窗口必须容纳缩放后的完整卡片。 */
async function shot(htmlFile, outFile, zoom) {
  const list = goodBrowser ? [goodBrowser] : browserCandidates().filter(p => !badBrowsers.has(p))
  if (!list.length) {
    throw new Error(
      '没找到可用的 Chrome / Chromium。装一个（apt install chromium），或用环境变量指定：GACHA_CHROME=/usr/bin/chromium，' +
        '也可以执行 npx puppeteer browsers install chrome'
    )
  }

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--allow-file-access-from-files',
    '--force-device-scale-factor=1',
    // 十连原宽 1333px，3 倍时为 3999px。预留边距，截图后裁白边。
    `--window-size=${Math.max(3600, Math.ceil(1400 * zoom))},9000`,
    `--screenshot=${outFile}`,
    pathToFileURL(htmlFile).href
  ]

  let lastErr = null
  for (const exe of list) {
    try {
      fs.rmSync(outFile, { force: true })
    } catch {
      /* 忽略 */
    }

    const ok = async () => fs.existsSync(outFile)

    try {
      await runBrowser(exe, args)
      if (!(await ok())) throw new Error('没有产出截图')
    } catch (err) {
      // 容器自带的 Chromium 常因旧版 libnssutil3.so 与系统 libsoftokn3.so 冲突而 FATAL，
      // 换成系统库目录再试一次通常能起来
      const nssConflict = /libnss|NSSUTIL|nss_util/i.test(String(err?.stderr || err?.message || ''))
      const libs = nssConflict ? systemLibDirs() : null
      if (libs) {
        try {
          fs.rmSync(outFile, { force: true })
          await runBrowser(exe, args, {
            ...process.env,
            LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ? `${libs}:${process.env.LD_LIBRARY_PATH}` : libs
          })
          if (!(await ok())) throw new Error('改用系统库后仍未产出截图')
          globalThis.logger?.mark?.(`[抽卡插件] ${exe} 自带 NSS 库版本冲突，已改用系统库出图`)
        } catch (err2) {
          badBrowsers.add(exe)
          lastErr = err2
          globalThis.logger?.warn?.(`[抽卡插件] 浏览器不可用（${exe}，含系统库重试）：${briefErr(err2)}`)
          continue
        }
      } else {
        badBrowsers.add(exe)
        lastErr = err
        globalThis.logger?.warn?.(`[抽卡插件] 浏览器不可用（${exe}）：${briefErr(err)}`)
        continue
      }
    }

    if (goodBrowser !== exe) {
      goodBrowser = exe
      globalThis.logger?.mark?.(`[抽卡插件] 出图浏览器：${exe}`)
    }
    return outFile
  }
  throw lastErr ?? new Error('所有候选浏览器都启动失败')
}

/** 只留关键行，方便看出是 NSS / 权限 / 缺库 */
function briefErr(err) {
  return (
    String(err?.stderr || err?.message || err)
      .split('\n')
      .filter(l => /FATAL|ERROR|error while loading|cannot|not found/i.test(l))
      .slice(0, 2)
      .join(' | ') || String(err?.message || err)
  )
}

/** shotium 引擎（进程内的 Chromium 内核，不需要浏览器进程） */
let shotiumReady

async function startShotium() {
  try {
    const mod = await import('@pixel.js/shotium')
    const engine = mod?.default ?? mod
    engine.start({ cacheMaxBytes: 64 * 1024 * 1024 })
    globalThis.logger?.mark?.('[抽卡插件] 出图方式：shotium 进程内渲染（不需要浏览器）')
    return engine
  } catch (err) {
    globalThis.logger?.warn?.(`[抽卡插件] shotium 不可用，改用浏览器截图：${err?.message ?? err}`)
  }
  return null
}

/** 用 shotium 渲染一张图；不可用或失败返回 null，交给浏览器兜底 */
async function renderByShotium(htmlFile, quality) {
  // 并发首图共用同一次初始化，避免尚未就绪时误判后端不可用。
  const engine = await (shotiumReady ??= startShotium())
  if (!engine) return null

  for (const selector of ['#container', 'body']) {
    try {
      const res = await engine.screenshot({
        file: pathToFileURL(htmlFile).href,
        type: 'jpeg',
        quality,
        // 视口要宽于内容（模板 html{zoom:2}，百连 10 列约 2700px），否则右侧会被裁
        viewport: { width: 3200, height: 2200 },
        scale: 1,
        // 模板会用相对路径引用 resources 下的图片，file:// 文档必须放开子资源
        allowFileAccess: true,
        pageGotoParams: { waitUntil: 'load', timeout: 60000 },
        selector
      })
      const img = res?.image
      if (img) return Buffer.isBuffer(img) ? img : Buffer.from(img)
    } catch (err) {
      // 选择器没匹配才换下一个，其它错误直接抛出
      if (!/no element matches/i.test(String(err?.message || err))) throw err
    }
  }
  return null
}

// 浏览器截图带白边，裁掉后以 4:4:4 JPEG 输出。Shotium 已直接输出 JPEG。
let runtime
async function cropScreenshot(file, quality) {
  runtime ??= require('wasm-vips')().then(vips => {
    vips.concurrency(2)
    return vips
  })
  const vips = await runtime
  const image = vips.Image.newFromBuffer(await fs.promises.readFile(file))
  let cropped, polished
  try {
    const { left, top, width, height } = image.findTrim({ background: [255, 255, 255], threshold: 6 })
    if (width && height) cropped = image.crop(left, top, width, height)
    polished = (cropped || image).sharpen({ sigma: 0.7 })
    return Buffer.from(polished.writeToBuffer('.jpg', { Q: quality, subsample_mode: 'off' }))
  } finally {
    polished?.delete()
    cropped?.delete()
    image.delete()
  }
}

// Shotium 不执行页面脚本。缓存的本地素材可能已被移走或损坏，
// 在套用模板之前去掉失效地址，沿用模板原有的无图布局。
async function checkArtwork(payload) {
  if (!payload.rows && !payload.pools) return payload
  const checked = new Map()
  const source = url => {
    if (!url?.startsWith('file:')) return url
    if (!checked.has(url)) {
      checked.set(url, (async () => {
        try {
          const { width, height } = await imageSizeFromFile(fileURLToPath(url))
          if (!width || !height) return ''
          return url
        } catch {
          return ''
        }
      })())
    }
    return checked.get(url)
  }
  const card = async item => ({ ...item, src: await source(item.src) })
  const data = { ...payload }
  if (data.single) data.single = { ...await card(data.single), splash: await source(data.single.splash) }
  if (data.rows) data.rows = await Promise.all(data.rows.map(async row => ({
    ...row,
    items: await Promise.all(row.items.map(card)),
    splash: await source(row.splash?.splash) ? row.splash : null
  })))
  if (data.pools) data.pools = await Promise.all(data.pools.map(async pool => (
    pool.items ? { ...pool, items: await Promise.all(pool.items.map(card)) } : pool
  )))
  return data
}

/**
 * 渲染一个模板出图。
 * payload 里的 tplFile / cssZoom / versionHtml 等字段与云崽渲染器一致。
 */
export async function renderTemplate(name, payload) {
  const template = require('art-template')

  const html = fs.readFileSync(payload.tplFile, 'utf8')
  const rendered = template.render(html, {
    cssZoom: payload.cssZoom ?? 2,
    versionHtml: payload.versionHtml ?? '',
    ...await checkArtwork(payload)
  })

  fs.mkdirSync(TMP, { recursive: true })
  const tag = `${name}-${randomUUID()}`
  const htmlFile = path.join(TMP, `${tag}.html`)
  const pngFile = path.join(TMP, `${tag}.png`)

  // 白底便于裁剪，避免模板浅色背景留边
  const withBg = rendered.replace('</head>', '<style>html,body{background:#ffffff !important}</style></head>')
  fs.writeFileSync(htmlFile, withBg)

  try {
    // ① shotium：进程内渲染，不依赖系统浏览器（云崽那边也是用这个）
    const quick = await renderByShotium(htmlFile, payload.quality ?? 90)
    if (quick) return quick

    // ② 浏览器无头截图兜底
    await shot(htmlFile, pngFile, payload.cssZoom ?? 2)
    return await cropScreenshot(pngFile, payload.quality ?? 90)
  } finally {
    for (const f of [htmlFile, pngFile]) {
      try {
        fs.rmSync(f, { force: true })
      } catch {
        /* 忽略 */
      }
    }
  }
}
