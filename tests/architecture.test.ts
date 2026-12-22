import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import test from 'node:test'
import ts from 'typescript'

test('race simulation compiles with just ECMAScript and its own modules', () => {
  const root = resolve('src/simulation')
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => resolve(root, file))
  assert.ok(sources.length > 0)
  const program = ts.createProgram(sources, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts'],
    types: [],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
  })
  for (const file of program.getSourceFiles()) {
    if (program.isSourceFileDefaultLibrary(file)) continue
    assert.ok(resolve(file.fileName).startsWith(root + sep), 'Unexpected dependency: ' + file.fileName)
  }
  const errors = ts.getPreEmitDiagnostics(program)
  assert.deepEqual(errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')), [])
})
