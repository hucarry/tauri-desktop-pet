import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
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
  const pngPath = join(tmpdir(), `deskpet-preview-${Date.now()}.png`)
  const filters = buildBaseFilters(options)
  const args = [
    '-y',
    '-hide_banner',
    '-ss',
    String(options.frameTime || 0),
    '-i',
    resolve(options.inputPath),
    '-frames:v',
    '1',
  ]
  if (filters.length > 0) args.push('-vf', filters.join(','))
  args.push(pngPath)
  await run(ffmpeg, args)
  const data = readFileSync(pngPath).toString('base64')
  return { ok: true, image: `data:image/png;base64,${data}` }
}

async function exportClip(options) {
  assertInput(options.inputPath)
  const name = sanitizeName(options.name)
  const subdir = options.kind === 'bridge' ? 'bridges' : 'clips'
  const outDir = join(appRoot, 'public', 'assets', subdir)
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, `${name}.webm`)
  const crf = clampInt(options.crf, 4, 63, 26)
  const filters = await buildExportFilters(options)

  const args = ['-y', '-hide_banner', '-i', resolve(options.inputPath)]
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
    outPath,
  )

  await run(ffmpeg, args)
  const stats = statSync(outPath)
  const suggestion = await suggestWindow(options)
  return {
    ok: true,
    outPath,
    clipPath: `/assets/${subdir}/${name}.webm`,
    bytes: stats.size,
    suggestion,
  }
}

async function suggestWindow(options) {
  if (options.fitMode === 'normalize') {
    const width = clampInt(options.canvasWidth, 2, 4096, 720)
    const height = clampInt(options.canvasHeight, 2, 4096, 720)
    return {
      width: Math.round(width / 2),
      height: Math.round(height / 2),
      note: `normalized canvas ${width}x${height}`,
    }
  }
  if (options.fitMode !== 'crop') return null
  const crop = await detectCrop(options)
  return {
    width: Math.round(crop.w / 2),
    height: Math.round(crop.h / 2),
    note: `alpha bbox ${crop.w}x${crop.h} at ${crop.x},${crop.y}`,
  }
}

async function buildExportFilters(options) {
  const filters = buildBaseFilters(options)

  if (options.fitMode === 'crop') {
    if (options.cropBox) {
      filters.push(`crop=${String(options.cropBox).trim()}`)
    } else {
      const crop = await detectCrop(options)
      filters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`)
    }
  }

  if (options.fitMode === 'normalize') {
    const crop = await detectCrop(options)
    const targetHeight = even(clampInt(options.targetHeight, 2, 4096, 600))
    const canvasWidth = even(clampInt(options.canvasWidth, 2, 4096, 720))
    const canvasHeight = even(clampInt(options.canvasHeight, 2, 4096, 720))
    const scaledWidth = even(Math.round((crop.w * targetHeight) / crop.h))
    if (scaledWidth > canvasWidth || targetHeight > canvasHeight) {
      throw new Error(
        `Scaled subject ${scaledWidth}x${targetHeight} exceeds canvas ${canvasWidth}x${canvasHeight}.`,
      )
    }
    filters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`)
    filters.push(`scale=${scaledWidth}:${targetHeight}:flags=lanczos`)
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

async function detectCrop(options) {
  const filters = buildBaseFilters(options)
  filters.push('alphaextract', 'cropdetect=limit=16:round=2:reset=0')
  const result = await run(ffmpeg, ['-hide_banner', '-i', resolve(options.inputPath), '-vf', filters.join(','), '-f', 'null', '-'])
  const matches = [...result.stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)]
  if (matches.length === 0) throw new Error('No alpha crop box detected. Check green-screen settings or alpha channel.')
  const last = matches[matches.length - 1]
  return {
    w: Number(last[1]),
    h: Number(last[2]),
    x: Number(last[3]),
    y: Number(last[4]),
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
    child.stdout.on('data', (data) => {
      stdout += data
    })
    child.stderr.on('data', (data) => {
      stderr += data
    })
    child.on('error', rejectRun)
    child.on('close', (code) => {
      if (code === 0) resolveRun({ stdout, stderr })
      else rejectRun(new Error(stderr.split('\n').slice(-16).join('\n') || `${exe} exited with ${code}`))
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
  const command = process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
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
