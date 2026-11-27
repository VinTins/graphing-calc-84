import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const [source] = process.argv.slice(2)
if (!source) throw new Error('Usage: node tools/vendor-giac.mjs <giac-2.1.0/doc/giacwasm.js>')
const original = readFileSync(source)
const sha = value => createHash('sha256').update(value).digest('hex')
if (sha(original) !== '99c10e3dc9d287579ee39dd2166e82eb7b7666e59d1d26c458995dd69ad72e7a')
  throw new Error('The upstream Giac loader checksum did not match.')

const text = original.toString('utf8')
const prefix = 'var wasmBinaryFile="data:application/octet-stream;base64,'
const start = text.indexOf(prefix)
const end = text.indexOf('"', start + prefix.length)
if (start < 0 || end < 0) throw new Error('The upstream file does not contain an embedded WebAssembly payload.')
const bytes = Buffer.from(text.slice(start + prefix.length, end), 'base64')
if (sha(bytes) !== 'e04d440f5aa4e099ab297740f306d3b501e954626313b8117c8abc42bb215e02')
  throw new Error('The Giac WebAssembly payload checksum did not match.')

const loader = (text.slice(0, start) + 'var wasmBinaryFile="giac.wasm"' + text.slice(end + 1))
  .replace('var Module=typeof Module!=="undefined"?Module:{};', 'var Module=globalThis.Graph84GiacModule;')
  .replace(/\r\n/gu, '\n')
  .trimEnd() + '\n'
writeFileSync(new URL('../public/cas/giac.js', import.meta.url), loader)
writeFileSync(new URL('../public/cas/giac.wasm', import.meta.url), bytes)
