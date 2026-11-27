/* Isolate Giac and keep the worker's context reproducible after a restart. */
let evaluateGiac
let installed = []
const version = new Promise((resolve, reject) => {
  self.Graph84GiacModule = {
    locateFile: name => new URL(name, self.location.href).href,
    print() {},
    printErr() {},
    onAbort: reject,
    onRuntimeInitialized() {
      evaluateGiac = self.Graph84GiacModule.cwrap('caseval', 'string', ['string'])
      resolve(JSON.parse(evaluateGiac('version()')))
    },
  }
  importScripts('giac.js')
})

function text(expression) {
  const value = evaluateGiac('string(' + expression + ')')
  return JSON.parse(value).replace(/\b(?:list|matrix|seq)(?=\[)/gu, '')
}

self.onmessage = async ({ data }) => {
  const { id, request } = data
  try {
    const engine = await version
    if (!request) {
      self.postMessage({ id, engine })
      return
    }
    for (const name of installed) evaluateGiac('purge(' + name + ')')
    installed = []
    evaluateGiac('angle_radian:=' + (request.degrees ? '0' : '1'))
    for (const binding of request.bindings) {
      const { name, parameters, expression } = binding
      const value = parameters?.length ? '(' + parameters.join(',') + ')->(' + expression + ')' : '(' + expression + ')'
      evaluateGiac(name + ':=' + value)
      installed.push(name)
    }
    let result = text(request.expression)
    if (request.numericSolve && result.startsWith('[')) result = result.slice(1, -1).split(',')[0] || '[]'
    const approximate = request.numeric && result !== 'undef' ? text('evalf(' + result + ')') : undefined
    self.postMessage({ id, result, approximate })
  } catch {
    self.postMessage({ id, error: evaluateGiac ? 'SYNTAX' : 'VERSION' })
  }
}
