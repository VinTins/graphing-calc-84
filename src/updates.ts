export async function offerUpdates(
  serviceWorkers: ServiceWorkerContainer,
  base: string,
  banner: HTMLButtonElement,
  saveBeforeReload: () => Promise<boolean>,
  reload: () => void,
): Promise<void> {
  const registration = await serviceWorkers.register(base + 'sw.js', { scope: base })
  let accepting = false
  let reloadRequested = false

  function watch(worker: ServiceWorker | null) {
    if (!worker) return
    const alreadyControlled = Boolean(serviceWorkers.controller || registration.active)
    function showIfWaiting() {
      if (alreadyControlled && worker?.state === 'installed') banner.hidden = false
    }
    worker.addEventListener('statechange', showIfWaiting)
    showIfWaiting()
  }

  registration.addEventListener('updatefound', () => watch(registration.installing))
  watch(registration.installing)
  banner.hidden = !registration.waiting
  serviceWorkers.addEventListener('controllerchange', () => {
    if (reloadRequested) reload()
  })

  banner.addEventListener('click', () => {
    if (accepting) return
    accepting = true
    banner.disabled = true
    void (async () => {
      if (!await saveBeforeReload()) return
      const waiting = registration.waiting
      if (waiting) {
        reloadRequested = true
        waiting.postMessage({ type: 'SKIP_WAITING' })
      } else {
        reload()
      }
    })().finally(() => {
      if (!reloadRequested) {
        accepting = false
        banner.disabled = false
      }
    })
  })
}
