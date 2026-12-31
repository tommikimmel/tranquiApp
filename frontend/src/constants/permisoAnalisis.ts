// Texto del permiso de análisis. Si cambia, subir también VERSION_TEXTO en Consentimientos.java (identidad): cada decisión
// guarda qué versión se mostró.
export const PERMISO_ANALISIS_TITULO = 'Usar mis datos para estadísticas'

export const textoPermisoAnalisis = (esProfesional: boolean) =>
  'Permito que Tranqui use los datos de mis turnos y pagos (fechas, asistencia, montos y cómo llegué al sitio) para estadísticas y '
  + `para mejorar el servicio. No incluye ${esProfesional ? 'la historia clínica ni lo que hablo con mis pacientes' : 'mi historia clínica ni lo que hablo con mi profesional'}. `
  + `Es opcional y puedo cambiarlo cuando quiera en ${esProfesional ? 'Configuración' : 'Mi Cuenta'}.`
