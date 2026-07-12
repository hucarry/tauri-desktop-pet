export type SettingsTheme = 'light' | 'system' | 'dark'

export interface Settings {
  personality: string
  alwaysOnTop: boolean
  showDebug: boolean
  theme: SettingsTheme
}

const DEFAULTS: Settings = {
  personality: 'lazy',
  alwaysOnTop: true,
  showDebug: false,
  theme: 'system',
}

const STORAGE_KEYS: Record<keyof Settings, string> = {
  personality: 'deskpet_personality',
  alwaysOnTop: 'deskpet_always_on_top',
  showDebug: 'deskpet_show_debug',
  theme: 'deskpet_theme',
}

function readKey<K extends keyof Settings>(key: K): Settings[K] {
  const raw = localStorage.getItem(STORAGE_KEYS[key])
  if (raw === null) return DEFAULTS[key]

  const defaultValue = DEFAULTS[key]
  if (typeof defaultValue === 'boolean') {
    return (raw === 'true') as Settings[K]
  }
  if (key === 'theme') {
    return (
      raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULTS.theme
    ) as Settings[K]
  }
  return raw as Settings[K]
}

function writeKey<K extends keyof Settings>(key: K, value: Settings[K]): void {
  localStorage.setItem(STORAGE_KEYS[key], String(value))
}

export const settings = {
  get<K extends keyof Settings>(key: K): Settings[K] {
    return readKey(key)
  },
  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    writeKey(key, value)
  },
}
