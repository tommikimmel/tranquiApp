/** Textos de la asistencia de un turno, por el código que guarda el servidor. */
export const TEXTOS_ASISTENCIA: Record<string, string> = {
  ESPERANDO: 'Sin marcar',
  LLEGO: 'Llegó',
  AUSENTE: 'Ausente',
  COMPLETADA: 'Terminado',
}

export const textoAsistencia = (asistencia?: string | null) => TEXTOS_ASISTENCIA[asistencia ?? ''] ?? TEXTOS_ASISTENCIA.ESPERANDO
