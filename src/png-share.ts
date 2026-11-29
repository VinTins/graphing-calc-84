import type { CalculatorStore } from './calculator-state'
import { calculationImage, copyScreen, graphImage, hasGraphImage, pngFile, shareableCalculation } from './share-images'

type ShareTarget = Pick<Navigator, 'share' | 'canShare'>
type Download = (name: string, blob: Blob) => void
const imageKinds = ['screen', 'calculation', 'graph'] as const
type ImageKind = typeof imageKinds[number]

export function canSharePng(target: Partial<ShareTarget>, file: File): boolean {
  try { return typeof target.share === 'function' && target.canShare?.({ files: [file] }) === true }
  catch { return false }
}

export async function sendPng(target: Partial<ShareTarget>, file: File, download: Download) {
  if (canSharePng(target, file)) {
    try {
      // Start native sharing while the button click still has user activation.
      await target.share!({ files: [file] })
      return 'shared'
    } catch (error) {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return 'cancelled'
    }
  }
  download(file.name, file)
  return 'downloaded'
}

export const screenHoldMs = 550
const maxMovement = 8

function screenHold(canvas: HTMLCanvasElement, open: () => void): void {
  let held: { id: number; x: number; y: number; timer: number } | undefined
  const stop = () => {
    if (held) window.clearTimeout(held.timer)
    held = undefined
  }
  window.addEventListener('pointerdown', event => {
    if (held && held.id !== event.pointerId) stop()
  }, true)
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    stop()
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: window.setTimeout(() => {
      stop()
      open()
    }, screenHoldMs) }
  })
  window.addEventListener('pointermove', event => {
    if (held?.id === event.pointerId && Math.hypot(event.clientX - held.x, event.clientY - held.y) > maxMovement) stop()
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    window.addEventListener(type, event => { if (held?.id === event.pointerId) stop() })
  for (const type of ['blur', 'pagehide', 'resize'] as const) window.addEventListener(type, stop)
}

export function bindPngSharing(canvas: HTMLCanvasElement, dialog: HTMLDialogElement, store: CalculatorStore, download: Download) {
  const option = (kind: ImageKind) => dialog.querySelector<HTMLInputElement>('[value="' + kind + '"]')!
  const picture = dialog.querySelector('img')!
  const status = dialog.querySelector<HTMLOutputElement>('.share-status')!
  const action = dialog.querySelector<HTMLButtonElement>('.share-action')!
  const manualDownload = dialog.querySelector<HTMLButtonElement>('.share-download')!
  let beforeMem: { canvas: HTMLCanvasElement; home: CalculatorStore['state']['home'] } | undefined
  let preview: AbortController | undefined
  let pictureUrl: string | undefined
  let file: File | undefined
  let sharing: File | undefined

  function discardPreview(): void {
    preview?.abort()
    preview = undefined
    file = undefined
    picture.hidden = true
    picture.removeAttribute('src')
    if (pictureUrl) URL.revokeObjectURL(pictureUrl)
    pictureUrl = undefined
  }

  function open(previous?: HTMLCanvasElement): void {
    if (dialog.open || document.querySelector('dialog[open]')) return
    const state = store.state
    if (state.screen.kind === 'off') return
    const screen = previous ?? copyScreen(canvas)
    const calculation = shareableCalculation(state)
    const graphAvailable = hasGraphImage(state)
    option('screen').checked = true
    option('calculation').disabled = !calculation
    option('graph').disabled = !graphAvailable
    sharing = undefined
    dialog.showModal()

    async function prepare(kind: ImageKind): Promise<void> {
      discardPreview()
      const request = new AbortController()
      preview = request
      action.disabled = true
      manualDownload.hidden = true
      showStatus('Preparing PNG…')
      try {
        const source = kind === 'screen' ? screen : kind === 'calculation' && calculation
          ? calculationImage(calculation, state.modes) : await graphImage(state, request.signal)
        const encoded = await pngFile(source, 'graphing-calc-84-' + kind + '.png')
        if (request.signal.aborted) return
        file = encoded
        pictureUrl = URL.createObjectURL(encoded)
        picture.src = pictureUrl
        picture.hidden = false
        const native = canSharePng(navigator, encoded)
        action.textContent = native ? 'Share PNG' : 'Download PNG'
        manualDownload.hidden = !native
        action.disabled = false
        showStatus('')
      } catch {
        if (!request.signal.aborted) showStatus('Could not prepare this PNG. Choose another image.', true)
      }
    }
    for (const kind of imageKinds) option(kind).onchange = () => { void prepare(kind) }
    void prepare('screen')
  }

  function showStatus(message: string, error = false): void {
    status.textContent = message
    status.toggleAttribute('data-error', error)
  }

  action.addEventListener('click', () => {
    if (!file || sharing) return
    const sending = file
    sharing = sending
    const request = preview
    void sendPng(navigator, file, download).then(result => {
      if (sharing === sending) sharing = undefined
      if (preview !== request) return
      if (result !== 'cancelled') dialog.close()
    }, () => {
      if (sharing === sending) sharing = undefined
      if (preview !== request) return
      showStatus('Could not share or download the PNG.', true)
    })
  })
  manualDownload.addEventListener('click', () => {
    if (!file || sharing) return
    try {
      download(file.name, file)
      dialog.close()
    } catch {
      showStatus('Could not download the PNG.', true)
    }
  })
  dialog.querySelector('.share-cancel')!.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', discardPreview)
  screenHold(canvas, () => open())
  return {
    rememberScreen: () => { beforeMem = { canvas: copyScreen(canvas), home: store.state.home } },
    shareFromMem: () => open(beforeMem?.home === store.state.home ? beforeMem.canvas : undefined),
  }
}
