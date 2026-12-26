import { API, CUENTAS, sesion } from './soporte'

// En el CI el stack arranca de cero (imágenes recién construidas y npm install del frontend): hasta 10 min.
async function waitFor(url: string, label: string, listo: (res: Response) => Promise<boolean> | boolean = () => true, timeoutMs = 600000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok && await listo(res)) {
        console.log(`[global-setup] ${label} ready (${url})`)
        return
      }
    } catch {
      // still starting up
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error(`[global-setup] ${label} did not become ready within ${timeoutMs}ms (${url})`)
}

export default async function globalSetup() {
  await waitFor(`${API}/api/health`, 'api')
  await waitFor(process.env.E2E_URL ?? 'http://localhost:5173/', 'frontend')
  // En el primer arranque la API responde antes de que cada servicio copie los datos de demo del monolito. Lucía
  // aparece en el buscador recién con su perfil y su suscripción copiados; la cuenta de admin la crea identidad después.
  await waitFor(`${API}/api/medicos`, 'datos de demo', async (res) => (await res.text()).includes('Lucía'))
  await sesion(CUENTAS.admin)
}
