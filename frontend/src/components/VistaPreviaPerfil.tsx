/** Cómo ven los pacientes al profesional en el buscador, mientras completa o edita su perfil. */
export default function VistaPreviaPerfil({ foto, nombre, apellido, especialidad, anios, descripcion, tags }: {
  foto: string; nombre: string; apellido: string; especialidad: string; anios: string; descripcion: string; tags: string[]
}) {
  return (
    <aside className="config-inicial__vista-previa" aria-label="Vista previa en el buscador">
      <p className="config-inicial__vista-previa-titulo">Así te ven en el buscador</p>
      <div className="config-inicial__tarjeta">
        <span className="config-inicial__tarjeta-foto">
          {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">{(nombre || '?')[0]}{(apellido || '')[0]}</span>}
        </span>
        <p className="config-inicial__tarjeta-nombre">{nombre} {apellido}</p>
        <p className="config-inicial__tarjeta-especialidad">{especialidad || 'Tu especialidad'}{anios ? ` · ${anios} años de experiencia` : ''}</p>
        <p className="config-inicial__tarjeta-descripcion">{descripcion.trim() || 'Acá va lo que escribas sobre vos.'}</p>
        {tags.length > 0 && (
          <ul className="config-inicial__tarjeta-tags">{tags.slice(0, 4).map(t => <li key={t}>{t}</li>)}</ul>
        )}
      </div>
    </aside>
  )
}
