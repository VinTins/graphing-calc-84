import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const base = '/graphing-calc-84/'
const root = new URL('../dist/', import.meta.url)
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.woff2': 'font/woff2',
  '.json': 'application/manifest+json',
  '.png': 'image/png',
}
let revision = 0

createServer(async (request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname
  if (request.method === 'POST' && path === '/__test/update') {
    revision++
    response.writeHead(204).end()
    return
  }
  if (!path.startsWith(base) || path.includes('%')) {
    response.writeHead(404).end()
    return
  }
  const name = path.slice(base.length) || 'index.html'
  try {
    const file = await readFile(new URL('./' + name, root))
    response.writeHead(200, {
      'Content-Type': types[extname(name)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    response.end(name === 'sw.js' ? Buffer.concat([file, Buffer.from('\n// test revision ' + revision)]) : file)
  } catch {
    response.writeHead(404).end()
  }
}).listen(4184, '127.0.0.1')
