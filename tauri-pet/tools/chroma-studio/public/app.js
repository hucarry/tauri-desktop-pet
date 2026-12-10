const $ = id => document.getElementById(id)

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
  sourceHeadWidth: $('sourceHeadWidth'),
  calibration: $('calibration'),
  calibrationPreview: $('calibrationPreview'),
  calibrationStatus: $('calibrationStatus'),
  calibrateButton: $('calibrateButton'),
  canvasWidth: $('canvasWidth'),
  canvasHeight: $('canvasHeight'),
  log: $('log'),
  previewImage: $('previewImage'),
  previewEmpty: $('previewEmpty'),
  greenOptions: $('greenOptions'),
  normalizeOptions: $('normalizeOptions'),
}

let calibrationStart
let calibrationActive = false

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
    controls.sourceHeadWidth.value = ''
    controls.calibration.classList.remove('hidden')
    controls.calibrationStatus.textContent = '预览当前视频后标出本段猫头宽度。'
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
    showCalibrationPreview(result.sourceImage)
    log('预览已更新。')
  })
})

$('exportButton').addEventListener('click', async () => {
  await withBusy('正在导出 WebM...', async () => {
    const result = await post('/api/export', readOptions())
    const mb = (result.bytes / 1024 / 1024).toFixed(2)
    log(`导出完成：${result.outPath}\n项目路径：${result.clipPath}\n大小：${mb} MB`)
    if (result.suggestion) {
      log(
        `建议窗口：width=${result.suggestion.width}, height=${result.suggestion.height}\n${result.suggestion.note}`,
      )
    }
    if (result.measurement) log(`跨帧中位主体高度：${result.measurement.typicalHeight} px`)
  })
})

loadHealth()
syncVisibility()

async function loadHealth() {
  try {
    const result = await fetch('/api/health').then(response => response.json())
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
    sourceHeadWidth: controls.sourceHeadWidth.value,
    canvasWidth: Number(controls.canvasWidth.value),
    canvasHeight: Number(controls.canvasHeight.value),
  }
}

controls.calibrateButton.addEventListener('click', () => {
  calibrationStart = undefined
  calibrationActive = true
  controls.calibrationStatus.textContent = '在预览帧上按住并横向拖动，框出猫头左右边缘。'
  controls.calibrationPreview.style.cursor = 'crosshair'
})

controls.calibrationPreview.addEventListener('pointerdown', event => {
  if (!calibrationActive) return
  calibrationStart = getCalibrationX(event)
  controls.calibrationPreview.setPointerCapture(event.pointerId)
})

controls.calibrationPreview.addEventListener('pointerup', event => {
  if (!calibrationActive || calibrationStart === undefined) return
  const width = Math.round(Math.abs(getCalibrationX(event) - calibrationStart))
  if (width < 2) {
    controls.calibrationStatus.textContent = '请沿猫头左右边缘横向拖动，再试一次。'
    calibrationStart = undefined
    return
  }
  controls.sourceHeadWidth.value = String(width)
  controls.calibrationStatus.textContent = `本段头宽 ${width} px。导出时会缩放到统一目标宽度。`
  controls.calibrationPreview.style.cursor = ''
  calibrationStart = undefined
  calibrationActive = false
})

function showCalibrationPreview(image) {
  const preview = document.createElement('img')
  preview.src = image
  preview.alt = '当前视频的猫咪帧'
  controls.calibrationPreview.replaceChildren(preview)
}

function getCalibrationX(event) {
  const preview = controls.calibrationPreview.firstElementChild
  const rect = preview.getBoundingClientRect()
  return ((event.clientX - rect.left) / rect.width) * preview.naturalWidth
}

function radioValue(name) {
  return document.querySelector(`input[name="${name}"]:checked`).value
}

function syncVisibility() {
  controls.greenOptions.classList.toggle('hidden', radioValue('sourceMode') !== 'green')
  controls.normalizeOptions.classList.toggle('hidden', radioValue('fitMode') === 'none')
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
