import { loadPyodide } from './pyodide.mjs'

const indexURL = new URL('./', import.meta.url).href
const runtime = loadPyodide({ indexURL, packageBaseUrl: indexURL }).then(py => {
  self.postMessage({ type: 'ready' })
  return py
}, () => {
  self.postMessage({ type: 'unavailable' })
  return undefined
})

self.onmessage = async ({ data: { source, input, filename } }) => {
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
  // An explicit byte newline also preserves genuinely blank input lines.
  py.setStdin({ stdin: () => lines[line++] })
  py.setStdout({ write, isatty: true })
  py.setStderr({ write, isatty: true })
  const globals = py.toPy({ __name__: '__main__', __file__: filename })
  let error = ''
  try {
    py.runPython(source, { globals, filename, return_mode: 'none' })
  } catch (cause) {
    error = String(cause).slice(-7_000)
  } finally {
    globals.destroy()
    // Finish any partial printed line before returning the transcript.
    try { py.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()') } catch {}
  }
  let text = new TextDecoder().decode(output.subarray(0, count))
  if (truncated) text += '\n[Output truncated]\n'
  if (error) text += (text && !text.endsWith('\n') ? '\n' : '') + error
  if (error.includes('EOFError: EOF when reading a line'))
    text += '\nAdd one line per input() call under Input, then run again.\n'
  self.postMessage({ type: 'result', output: { kind: error ? 'error' : 'done', text } })
}
