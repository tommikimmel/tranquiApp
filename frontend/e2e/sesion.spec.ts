import { test, expect } from '@playwright/test'
import { API, CUENTAS, entrar, entrarConFormulario, sesion, sesiones } from './soporte'

const TITULO = 'Tranqui está abierto en otra pestaña'

test('una sola pestaña activa: gana la última y "Usar acá" la recupera', async ({ page, context }) => {
  await entrar(page, CUENTAS.pacienteConHistoria)
  await expect(page.getByText('Mis Turnos', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  // Privacidad no es usar la cuenta: no bloquea.
  const legal = await context.newPage()
  await legal.goto('/privacidad')
  await expect(legal.getByRole('heading').first()).toBeVisible()
  await expect(page.getByText(TITULO)).toHaveCount(0)

  const otra = await context.newPage()
  await otra.goto('/')
  await expect(page.getByText(TITULO)).toBeVisible({ timeout: 15000 })
  await expect(otra.getByText(TITULO)).toHaveCount(0)

  await page.getByRole('button', { name: 'Usar acá' }).click()
  await expect(page.getByText(TITULO)).toHaveCount(0)
  await expect(otra.getByText(TITULO)).toBeVisible()
})

test('una sola sesión: entrar en otro lado cierra la anterior y dice por qué', async ({ page, browser }) => {
  await entrar(page, CUENTAS.pacienteConHistoria)
  await expect(page.getByText('Mis Turnos', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  const otroEquipo = await browser.newContext()
  const nueva = await otroEquipo.newPage()
  await entrarConFormulario(nueva, CUENTAS.pacienteConHistoria)
  await expect(nueva.getByText('Mis Turnos', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  // Sin tocar ni recargar la primera: tiene que enterarse sola.
  await expect(page.getByText(/Tu sesión se cerró porque entraste desde otro lugar/)).toBeVisible({ timeout: 15000 })
  await expect(page).toHaveURL(/\/login/)
  await otroEquipo.close()
})

test('cerrar sesión invalida el token: una copia ya no sirve', async ({ playwright }) => {
  const ctx = await sesion(CUENTAS.vencida)
  const { cookies, origins } = await ctx.storageState()
  const copia = await playwright.request.newContext({ baseURL: API, storageState: { cookies, origins } })
  expect((await copia.get('/api/auth/me')).status()).toBe(200)
  expect((await ctx.post('/api/auth/logout')).status()).toBe(200)
  sesiones.delete(CUENTAS.vencida)
  expect((await copia.get('/api/auth/me')).status()).toBe(401)
})
