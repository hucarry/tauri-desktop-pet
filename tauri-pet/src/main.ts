import './style.css'
import { getCurrentWindow } from '@tauri-apps/api/window'

function checkRoute(): void {
  const page = new URLSearchParams(window.location.search).get('page')
  const isSettingsWindow = page === 'settings' || getCurrentWindow().label === 'settings'
  const bootstrap = isSettingsWindow
    ? import('./bootstrap-settings').then(m => m.bootstrapSettings())
    : import('./bootstrap-pet').then(m => m.bootstrapPet())

  bootstrap.catch(err => {
    console.error('[main] failed to bootstrap:', err)
  })
}

checkRoute()
