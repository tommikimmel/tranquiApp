import { describe, expect, it } from 'vitest'
// jsdom no aplica media queries ni :active: se verifica la hoja en sí.
import css from './apple.css?raw'
import app from '../App.tsx?raw'

/** El contenido de un bloque @media, con llaves anidadas. */
function bloque(media: string): string {
  const inicio = css.indexOf(`@media (${media})`)
  expect(inicio, `falta @media (${media})`).toBeGreaterThan(-1)
  let nivel = 0
  for (let i = css.indexOf('{', inicio); i < css.length; i++) {
    if (css[i] === '{') nivel++
    if (css[i] === '}' && --nivel === 0) return css.slice(inicio, i)
  }
  throw new Error('bloque sin cerrar')
}

describe('apple.css', () => {
  it('se carga después de dashboard.css', () => {
    expect(app.indexOf("import './styles/apple.css'")).toBeGreaterThan(app.indexOf("import './styles/dashboard.css'"))
  })

  it('la escala al presionar solo existe sin reduced motion', () => {
    const sinPreferencia = bloque('prefers-reduced-motion: no-preference')
    expect(sinPreferencia).toContain('scale: 0.97')
    const resto = css.replace(sinPreferencia, '')
    expect(resto).not.toMatch(/:active\s*\{[^}]*scale:\s*0\.9/)
  })

  it('reduced motion cambia los modales a un fundido y mantiene feedback sin movimiento', () => {
    const reducido = bloque('prefers-reduced-motion: reduce')
    expect(reducido).toContain('apple-fade-in')
    expect(reducido).toMatch(/:active\s*\{\s*opacity/)
  })

  it('reduced transparency y más contraste vuelven sólidas las barras', () => {
    expect(bloque('prefers-reduced-transparency: reduce')).toContain('backdrop-filter: none')
    expect(bloque('prefers-contrast: more')).toContain('var(--color-surface)')
  })

  it('los títulos genéricos no pisan a los títulos con clase propia', () => {
    expect(css).not.toMatch(/:root\s+h[1-3]\b/)
  })
})
