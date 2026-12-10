import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const toolRoot = resolve(__dirname)
const appRoot = resolve(toolRoot, '..', '..')
const publicRoot = join(toolRoot, 'public')
const uploadRoot = join(toolRoot, '.cache', 'uploads')
const port = Number(process.env.PORT || 30170)
const activeExports = new Set()
const ffmpeg = findFfmpeg()

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
])

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host}`)
    if (req.method === 'GET' && url.pathname === '/') {
      return sendFile(res, join(publicRoot, 'index.html'))
    }
    if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
      return sendFile(res, join(publicRoot, url.pathname.replace('/assets/', '')))
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, { ok: true, ffmpeg, appRoot })
    }
    if (req.method === 'POST' && url.pathname === '/api/upload') {
      return sendJson(res, await uploadVideo(req, url))
    }
    if (req.method === 'POST' && url.pathname === '/api/dialog/file') {
      return sendJson(res, { path: await openFileDialog() })
    }
    if (req.method === 'POST' && url.pathname === '/api/preview') {
      const body = await readJson(req)
      return sendJson(res, await preview(body))
    }
    if (req.method === 'POST' && url.pathname === '/api/export') {
      const body = await readJson(req)
      return sendJson(res, await exportClip(body))
    }
    sendNotFound(res)
  } catch (error) {
    sendJson(res, { ok: false, error: error instanceof Error ? error.message : String(error) }, 500)
  }
})

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}`
  console.log(`[studio] DeskPet Chroma Studio`)
  console.log(`[studio] ffmpeg = ${ffmpeg}`)
  console.log(`[studio] open ${url}`)
  openBrowser(url)
})

async function uploadVideo(req, url) {
  mkdirSync(uploadRoot, { recursive: true })
  const rawName = url.searchParams.get('name') || 'input-video'
  const safeName = sanitizeUploadName(rawName)
  const outPath = join(uploadRoot, `${Date.now()}-${safeName}`)
  await pipeline(req, createWriteStream(outPath))
  const stats = statSync(outPath)
  if (stats.size === 0) throw new Error('Selected file was empty.')
  return { ok: true, path: outPath, bytes: stats.size }
}

async function preview(options) {
  assertInput(options.inputPath)
  const pngPath = join(tmpdir(), `deskpet-preview-${randomUUID()}.png`)
  const sourcePath = join(tmpdir(), `deskpet-source-${randomUUID()}.png`)
  const input = await videoInput(options.inputPath)
  const filters = await buildExportFilters(options, input)
  try {
    const previewArgs = frameArgs(options, input)
    if (filters.length > 0) previewArgs.push('-vf', filters.join(','))
    previewArgs.push(pngPath)
    await run(ffmpeg, previewArgs)
    const sourceArgs = frameArgs(options, input)
    const sourceFilters = buildBaseFilters(options)
    if (sourceFilters.length > 0) sourceArgs.push('-vf', sourceFilters.join(','))
    sourceArgs.push(sourcePath)
    await run(ffmpeg, sourceArgs)
    const data = readFileSync(pngPath).toString('base64')
    const source = readFileSync(sourcePath).toString('base64')
    return {
      ok: true,
      image: `data:image/png;base64,${data}`,
      sourceImage: `data:image/png;base64,${source}`,
    }
  } finally {
    await rm(pngPath, { force: true })
    await rm(sourcePath, { force: true })
  }
}

function frameArgs(options, input) {
  return ['-y', '-hide_banner', '-ss', String(options.frameTime || 0), ...input, '-frames:v', '1']
}

async function exportClip(options) {
  assertInput(options.inputPath)
  const name = sanitizeName(options.name)
  const subdir = options.kind === 'bridge' ? 'bridges' : 'clips'
  const outDir = join(appRoot, 'public', 'assets', subdir)
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, `${name}.webm`)
  const crf = clampInt(options.crf, 4, 63, 26)
  const input = await videoInput(options.inputPath)
  const filters = await buildExportFilters(options, input)
  const tempPath = join(outDir, `.${name}-${randomUUID()}.tmp.webm`)
  if (activeExports.has(outPath)) throw new Error(`An export is already running for ${name}.`)
  activeExports.add(outPath)

  const args = ['-y', '-hide_banner', ...input]
  if (filters.length > 0) args.push('-vf', filters.join(','))
  args.push(
    '-c:v',
    'libvpx-vp9',
    '-pix_fmt',
    'yuva420p',
    '-crf',
    String(crf),
    '-b:v',
    '0',
    '-auto-alt-ref',
    '0',
    '-row-mt',
    '1',
    '-tile-columns',
    '2',
    '-g',
    '9999',
    '-keyint_min',
    '9999',
    '-an',
    tempPath,
  )

  try {
    await run(ffmpeg, args)
    await rename(tempPath, outPath)
  } finally {
    await rm(tempPath, { force: true })
    activeExports.delete(outPath)
  }
  const stats = statSync(outPath)
  const suggestion = await suggestWindow(options, input)
  return {
    ok: true,
    measurement: options.fitMode === 'normalize' ? await detectCrop(options, input) : undefined,
    outPath,
    clipPath: `/assets/${subdir}/${name}.webm`,
    bytes: stats.size,
    suggestion,
  }
}

async function suggestWindow(options, input) {
  if (options.fitMode === 'normalize') {
    const width = clampInt(options.canvasWidth, 2, 4096, 960)
    const height = clampInt(options.canvasHeight, 2, 4096, 720)
    return {
      width: Math.round(width / 2),
      height: Math.round(height / 2),
      note: `shared canvas ${width}x${height}, bottom-center anchor`,
    }
  }
  if (options.fitMode !== 'crop') return null
  const crop = await detectCrop(options, input)
  return {
    width: Math.round(crop.w / 2),
    height: Math.round(crop.h / 2),
    note: `alpha bbox ${crop.w}x${crop.h} at ${crop.x},${crop.y}`,
  }
}

async function buildExportFilters(options, input) {
  const filters = buildBaseFilters(options)

  if (options.fitMode === 'crop') {
    if (options.cropBox) {
      filters.push(`crop=${String(options.cropBox).trim()}`)
    } else {
      const crop = await detectCrop(options, input)
      filters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}:exact=1`)
    }
  }

  if (options.fitMode === 'normalize') {
    const crop = await detectCrop(options, input)
    const targetHeight = even(clampInt(options.targetHeight, 2, 4096, 580))
    const canvasWidth = even(clampInt(options.canvasWidth, 2, 4096, 960))
    const canvasHeight = even(clampInt(options.canvasHeight, 2, 4096, 720))
    let scale = targetHeight / crop.typicalHeight
    if (options.sourceHeadWidth != null && options.sourceHeadWidth !== '') {
      const measured = Number(options.sourceHeadWidth)
      if (!Number.isFinite(measured) || measured <= 0) throw new Error('请输入有效的原片头宽。')
      scale = (176 * canvasWidth) / 960 / measured
    }
    const scaledWidth = Math.max(2, even(Math.round(crop.w * scale)))
    const scaledHeight = Math.max(2, even(Math.round(crop.h * scale)))
    if (scaledWidth > canvasWidth || scaledHeight > canvasHeight) {
      throw new Error(
        `猫的完整活动范围为 ${scaledWidth}×${scaledHeight}，超出画布 ${canvasWidth}×${canvasHeight}。请检查测量或截取镜头较稳定的片段。`,
      )
    }
    filters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}:exact=1`)
    filters.push(`scale=${scaledWidth}:${scaledHeight}:flags=lanczos,setsar=1`)
    filters.push(`pad=${canvasWidth}:${canvasHeight}:(ow-iw)/2:oh-ih:color=0x00000000`)
  }

  return filters
}

function buildBaseFilters(options) {
  const filters = []
  if (options.sourceMode === 'green') {
    const color = normalizeColor(options.keyColor || '#00ff00')
    const similarity = clampNumber(options.similarity, 0.01, 1, 0.18)
    const blend = clampNumber(options.blend, 0, 1, 0.08)
    filters.push(`chromakey=${color}:${similarity}:${blend}`)
  }
  return filters
}

async function videoInput(path) {
  const file = resolve(path)
  const { stderr } = await run(ffmpeg, [
    '-hide_banner',
    '-i',
    file,
    '-map',
    '0:v:0',
    '-c:v',
    'copy',
    '-frames:v',
    '0',
    '-f',
    'null',
    '-',
  ])
  const codec = stderr.match(/Stream #.*?Video: (vp8|vp9)\b/)?.[1]
  const input = ['-i', file]
  if (codec) input.unshift('-c:v', codec === 'vp9' ? 'libvpx-vp9' : 'libvpx')
  return input
}

async function detectCrop(options, input) {
  const filters = [...buildBaseFilters(options), 'alphaextract', 'bbox=min_val=16']
  const { stderr } = await run(ffmpeg, [
    '-hide_banner',
    ...input,
    '-vf',
    filters.join(','),
    '-an',
    '-f',
    'null',
    '-',
  ])
  const heights = []
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0
  for (const match of stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)) {
    const [w, h, x, y] = match.slice(1).map(Number)
    heights.push(h)
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + h)
  }
  if (!heights.length) throw new Error('没有检测到前景，请检查透明通道或绿幕参数。')
  heights.sort((a, b) => a - b)
  return {
    w: right - left,
    h: bottom - top,
    x: left,
    y: top,
    typicalHeight: heights[Math.floor(heights.length / 2)],
  }
}

function assertInput(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') throw new Error('Choose an input video first.')
  if (!existsSync(resolve(inputPath))) throw new Error(`Input file not found: ${inputPath}`)
}

function sanitizeName(value) {
  const name = String(value || '').trim()
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
    throw new Error('Output name must use letters, numbers, underscore, or dash.')
  }
  return name
}

function sanitizeUploadName(value) {
  const name = String(value || 'input-video')
    .split(/[\\/]/)
    .pop()
    .replace(/[^a-z0-9._-]+/gi, '_')
    .replace(/^_+|_+$/g, '')
  return name || 'input-video'
}

function normalizeColor(value) {
  const raw = String(value).trim().replace(/^#/, '')
  if (!/^[0-9a-f]{6}$/i.test(raw)) throw new Error('Key color must be a 6-digit hex color.')
  return `0x${raw.toUpperCase()}`
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function clampInt(value, min, max, fallback) {
  return Math.round(clampNumber(value, min, max, fallback))
}

function even(value) {
  return value % 2 === 0 ? value : value - 1
}

function findFfmpeg() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const pathDirs = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':')
  for (const dir of pathDirs) {
    const candidate = join(dir, exe)
    if (existsSync(candidate)) return candidate
  }
  if (process.platform === 'win32') {
    const candidates = [
      join(process.env.USERPROFILE || '', 'scoop', 'shims', 'ffmpeg.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
    ]
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate
    }
    const wingetRoot = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages')
    const found = findInTree(wingetRoot, 'ffmpeg.exe', 4)
    if (found) return found
  }
  throw new Error('ffmpeg not found. Install it or add it to PATH.')
}

function findInTree(root, filename, depth) {
  if (!root || depth < 0 || !existsSync(root)) return null
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) return full
    if (entry.isDirectory()) {
      const found = findInTree(full, filename, depth - 1)
      if (found) return found
    }
  }
  return null
}

function run(exe, args) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(exe, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', data => {
      stdout += data
    })
    child.stderr.on('data', data => {
      stderr += data
    })
    child.on('error', rejectRun)
    child.on('close', code => {
      if (code === 0) resolveRun({ stdout, stderr })
      else
        rejectRun(
          new Error(stderr.split('\n').slice(-16).join('\n') || `${exe} exited with ${code}`),
        )
    })
  })
}

async function openFileDialog() {
  if (process.platform !== 'win32') throw new Error('Native file dialog is currently Windows-only.')
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$d = New-Object System.Windows.Forms.OpenFileDialog',
    "$d.Filter = 'Video files|*.mp4;*.mov;*.mkv;*.webm;*.avi|All files|*.*'",
    '$d.Multiselect = $false',
    'if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $d.FileName }',
  ].join('; ')
  const result = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', script])
  return result.stdout.trim()
}

function openBrowser(url) {
  const command =
    process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

async function readJson(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

function sendFile(res, path) {
  if (!path.startsWith(publicRoot) || !existsSync(path)) return sendNotFound(res)
  const ext = extname(path).toLowerCase()
  res.writeHead(200, { 'content-type': mimeTypes.get(ext) || 'application/octet-stream' })
  res.end(readFileSync(path))
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

function sendNotFound(res) {
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
  res.end('Not found')
}
