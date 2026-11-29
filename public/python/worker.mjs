import { loadPyodide } from './pyodide.mjs'

const indexURL = new URL('./', import.meta.url).href
const runtime = loadPyodide({ indexURL, packageBaseUrl: indexURL }).then(py => {
  self.postMessage({ type: 'ready' })
  return py
}, () => {
  self.postMessage({ type: 'unavailable' })
  return undefined
})

const interactive = typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function'
let pendingReply

self.onmessage = ({ data }) => {
  if (data.type === 'reply') {
    const resolve = pendingReply
    pendingReply = undefined
    resolve?.(data.value)
  } else {
    void run(data)
  }
}

async function run({ source, input, filename }) {
  const py = await runtime
  if (!py) return
  const output = new Uint8Array(24_000)
  let count = 0
  let truncated = false
  const write = buffer => {
    const chunk = buffer.subarray(0, output.length - count)
    output.set(chunk, count)
    count += chunk.length
    truncated ||= chunk.length < buffer.length
    return buffer.length
  }
  const lines = input ? input.match(/[^\n]*\n|[^\n]+$/gu) ?? [] : []
  let line = 0
  const transcript = () => new TextDecoder().decode(output.subarray(0, count)) +
    (truncated ? '\n[Output truncated]\n' : '')
  py.setStdin({ stdin: () => lines[line++] })
  py.setStdout({ write, isatty: true })
  py.setStderr({ write, isatty: true })
  const globals = py.toPy({ __name__: '__main__', __file__: filename })
  const options = { globals, filename, return_mode: 'none' }
  const terminal = interactive ? py.toPy({}) : undefined
  let error = ''
  try {
    if (terminal) {
      terminal.set('read_reply', () => {
        if (line < lines.length) return lines[line++].replace(/\n$/u, '')
        return new Promise(resolve => {
          pendingReply = value => {
            write(new TextEncoder().encode(value + '\n'))
            resolve(value)
          }
          self.postMessage({ type: 'input', text: transcript() })
        })
      })
      py.runPython(`
import builtins
from pyodide.ffi import run_sync
original_input = builtins.input

def terminal_input(prompt='', /):
    print(str(prompt), end='', flush=True)
    reply = read_reply()
    return reply if isinstance(reply, str) else run_sync(reply)

builtins.input = terminal_input
`, { globals: terminal })
      await py.runPythonAsync(source, options)
    } else {
      py.runPython(source, options)
    }
  } catch (cause) {
    error = String(cause).slice(-7_000)
  } finally {
    pendingReply = undefined
    if (terminal) {
      try { py.runPython('builtins.input = original_input', { globals: terminal }) } finally { terminal.destroy() }
    }
    globals.destroy()
    // Finish any partial printed line before returning the transcript.
    try { py.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()') } catch {}
  }
  let text = transcript()
  if (error) text += (text && !text.endsWith('\n') ? '\n' : '') + error
  if (!interactive && error.includes('EOFError: EOF when reading a line'))
    text += '\nThis browser needs pre-entered replies. Add one line per input() call under Input, then run again.\n'
  self.postMessage({ type: 'result', output: { kind: error ? 'error' : 'done', text } })
}
