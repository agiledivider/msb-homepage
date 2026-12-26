/** Fitness (S6.3): the checks that make TypeScript notice missing data stay switched on. */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const tsconfig = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../tsconfig.json'), 'utf8'))

it.each(['strict', 'noUncheckedIndexedAccess', 'noImplicitOverride', 'verbatimModuleSyntax'])('%s is on', (flag) => {
  expect(tsconfig.compilerOptions[flag]).toBe(true)
})
