import { expect, it } from 'vitest'

const hojas = import.meta.glob<string>('./*.css', { query: '?raw', import: 'default', eager: true })

// Al comprimir, lightningcss borra la propiedad estándar si la prefijada va después, y Chromium ignora la prefijada.
it('ninguna regla pone -webkit-backdrop-filter después de backdrop-filter', () => {
  const reglas = Object.entries(hojas).flatMap(([archivo, css]) =>
    (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) ?? []).map((regla) => `${archivo}: ${regla.trim()}`))

  expect(reglas.some((regla) => /[{;\s]backdrop-filter\s*:/.test(regla))).toBe(true)
  expect(reglas.filter((regla) => /[{;\s]backdrop-filter\s*:[^{}]*-webkit-backdrop-filter\s*:/.test(regla))).toEqual([])
})
