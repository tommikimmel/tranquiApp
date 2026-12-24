/** Inicio, con la configuración completa y la matrícula todavía sin verificar por el equipo de Tranqui. */
export default function TarjetaEnVerificacion() {
  return (
    <section className="tarjeta-verificacion" aria-labelledby="tarjeta-verificacion-titulo">
      <span className="tarjeta-verificacion__icono" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" />
        </svg>
      </span>
      <div>
        <h2 id="tarjeta-verificacion-titulo" className="tarjeta-verificacion__titulo">Listo. Estamos verificando tu matrícula</h2>
        <p className="tarjeta-verificacion__texto">
          Tu cuenta está configurada. Cuando el equipo de Tranqui valide tu matrícula vas a aparecer en el buscador y
          esta tarjeta desaparece. Mientras tanto podés ajustar tu agenda, tus honorarios y tu perfil.
        </p>
      </div>
    </section>
  )
}
