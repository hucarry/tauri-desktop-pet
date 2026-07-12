const $ = (id) => document.getElementById(id)

const controls = {
  health: $('health'),
  fileInput: $('fileInput'),
  inputPath: $('inputPath'),
  name: $('name'),
  kind: $('kind'),
  keyColor: $('keyColor'),
  similarity: $('similarity'),
  blend: $('blend'),
  crf: $('crf'),
  frameTime: $('frameTime'),
  targetHeight: $('targetHeight'),
  canvasWidth: $('canvasWidth'),
  canvasHeight: $('canvasHeight'),
  log: $('log'),
  previewImage: $('previewImage'),
  previewEmpty: $('previewEmpty'),
  greenOptions: $('greenOptions'),
  normalizeOptions: $('normalizeOptions'),
}

for (const id of ['similarity', 'blend', 'crf']) {
  $(id).addEventListener('input', () => {
    $(`${id}Value`).textContent = $(id).value
  })
}

for (const input of document.querySelectorAll('input[name="sourceMode"], input[name="fitMode"]')) {
  input.addEventListener('change', syncVisibility)
}

$('chooseFile').addEventListener('click', async () => {
  controls.fileInput.click()
})

controls.fileInput.addEventListener('change', async () => {
  const file = controls.fileInput.files?.[0]
  if (!file) return
  await withBusy(`正在导入：${file.name}`, async () => {
    const result = await upload(file)
    controls.inputPath.value = result.path
    if (!controls.name.value || controls.name.value === 'idle_sit_loop') {
      controls.name.value = guessName(file.name)
    }
    const mb = (result.bytes / 1024 / 1024).toFixed(2)
    log(`已导入：${file.name}\n缓存路径：${result.path}\n大小：${mb} MB`)
  })
  controls.fileInput.value = ''
})

$('previewButton').addEventListener('click', async () => {
  await withBusy('生成预览中...', async () => {
    const result = await post('/api/preview', readOptions())
    controls.previewImage.src = result.image
    controls.previewImage.classList.add('visible')
    controls.previewEmpty.classList.add('hidden')
    log('预览已更新。')
  })
})

$('exportButton').addEventListener('click', async () => {
  await withBusy('正在导出 WebM...', async () => {
    const result = await post('/api/export', readOptions())
    const mb = (result.bytes / 1024 / 1024).toFixed(2)
    log(`导出完成：${result.outPath}\n项目路径：${result.clipPath}\n大小：${mb} MB`)
    if (result.suggestion) {
      log(`建议窗口：width=${result.suggestion.width}, height=${result.suggestion.height}\n${result.suggestion.note}`)
    }
  })
})

loadHealth()
syncVisibility()

async function loadHealth() {
  try {
    const result = await fetch('/api/health').then((response) => response.json())
    controls.health.textContent = `FFmpeg: ${result.ffmpeg}`
  } catch (error) {
    controls.health.textContent = 'FFmpeg 检查失败'
    logError(error)
  }
}

function readOptions() {
  return {
    inputPath: controls.inputPath.value.trim(),
    name: controls.name.value.trim(),
    kind: controls.kind.value,
    sourceMode: radioValue('sourceMode'),
    keyColor: controls.keyColor.value,
    similarity: Number(controls.similarity.value),
    blend: Number(controls.blend.value),
    fitMode: radioValue('fitMode'),
    crf: Number(controls.crf.value),
    frameTime: Number(controls.frameTime.value),
    targetHeight: Number(controls.targetHeight.value),
    canvasWidth: Number(controls.canvasWidth.value),
    canvasHeight: Number(controls.canvasHeight.value),
  }
}

function radioValue(name) {
  return document.querySelector(`input[name="${name}"]:checked`).value
}

function syncVisibility() {
  controls.greenOptions.classList.toggle('hidden', radioValue('sourceMode') !== 'green')
  controls.normalizeOptions.classList.toggle('hidden', radioValue('fitMode') !== 'normalize')
}

async function post(url, data) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok || result.ok === false) throw new Error(result.error || '请求失败')
  return result
}

async function upload(file) {
  const response = await fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: file,
  })
  const result = await response.json()
  if (!response.ok || result.ok === false) throw new Error(result.error || '上传失败')
  return result
}

async function withBusy(message, action) {
  log(message)
  setDisabled(true)
  try {
    await action()
  } catch (error) {
    logError(error)
  } finally {
    setDisabled(false)
  }
}

function setDisabled(disabled) {
  for (const element of document.querySelectorAll('button, input, select')) {
    element.disabled = disabled
  }
}

function log(message) {
  controls.log.textContent = `${message}\n\n${controls.log.textContent}`.trim()
}

function logError(error) {
  log(error instanceof Error ? error.message : String(error))
}

function guessName(path) {
  return path
    .split(/[\\/]/)
    .pop()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
}
