import './style.css'

function checkRoute(): void {
  const page = new URLSearchParams(window.location.search).get('page')
  const bootstrap =
    page === 'settings'
      ? import('./bootstrap-settings').then(m => m.bootstrapSettings())
      : import('./bootstrap-pet').then(m => m.bootstrapPet())

  bootstrap.catch(err => {
    console.error('[main] failed to bootstrap:', err)
  })
}

checkRoute()
