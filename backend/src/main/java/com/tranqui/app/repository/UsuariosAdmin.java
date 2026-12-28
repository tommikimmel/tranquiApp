package com.tranqui.app.repository;

import com.tranqui.app.model.Usuario;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Listado paginado y resumen de usuarios del panel de administración. Mismo comportamiento que
 * {@code Usuarios.paginaAdmin} y {@code Usuarios.resumen} de services/identidad.
 */
// @Component y no @Repository: la traducción de excepciones de JPA convertiría el 400 en un 500.
@Component
public class UsuariosAdmin {

    private static final Map<String, String> DIRECCIONES = Map.of("asc", "ASC", "desc", "DESC");

    private static final Map<String, String> ESTADOS = Map.of(
            "PENDIENTE", "rol = 'PSIQUIATRA' AND verificado_admin IS NOT TRUE",
            "VERIFICADO", "rol = 'PSIQUIATRA' AND verificado_admin IS TRUE");

    // El rol se busca por el código y por el nombre que ve el administrador.
    private static final String TEXTO_BUSCABLE = """
            LOWER(CONCAT_WS(' ', nombre, apellido, email, rol,
                CASE rol WHEN 'PSIQUIATRA' THEN 'profesional' WHEN 'ADMIN' THEN 'administrador' END))""";

    private final EntityManager em;

    /** Columnas por las que el administrador puede ordenar. Lo que llega del pedido solo elige una de esta lista. */
    private final Map<String, List<String>> ordenes;

    // La colación solo se cambia en los tests con H2, que no tiene COLLATE.
    public UsuariosAdmin(EntityManager em, @Value("${usuarios.admin.colacion:COLLATE \"es-x-icu\"}") String colacion) {
        this.em = em;
        this.ordenes = Map.of(
                "usuario", List.of("LOWER(nombre) " + colacion, "LOWER(apellido) " + colacion),
                "email", List.of("LOWER(email)"),
                "registro", List.of("fecha_registro"));
    }

    public record Pagina(List<Usuario> contenido, long total) {}

    public record Resumen(long total, long pendientes, long profesionalesVerificados, long pacientes) {}

    /** {@code buscar}, {@code rol} y {@code estado} vacíos no filtran. */
    @Transactional(readOnly = true)
    public Pagina pagina(String buscar, String rol, String estado, String orden, String direccion, int pagina, int tamano) {
        List<String> columnas = ordenes.get(orden);
        String sentido = DIRECCIONES.get(direccion);
        if (columnas == null || sentido == null) {
            throw new IllegalArgumentException("Orden inválido");
        }
        StringBuilder filtro = new StringBuilder(" FROM usuario WHERE TRUE");
        Map<String, Object> valores = new HashMap<>();
        if (!buscar.isBlank()) {
            filtro.append(" AND POSITION(LOWER(:buscar) IN ").append(TEXTO_BUSCABLE).append(") > 0");
            valores.put("buscar", buscar.trim());
        }
        if (!rol.isBlank()) {
            filtro.append(" AND rol = :rol");
            valores.put("rol", rol);
        }
        if (!estado.isBlank()) {
            String condicion = ESTADOS.get(estado);
            if (condicion == null) {
                throw new IllegalArgumentException("Estado inválido");
            }
            filtro.append(" AND ").append(condicion);
        }
        Query conteo = em.createNativeQuery("SELECT count(*)" + filtro);
        valores.forEach(conteo::setParameter);
        long total = ((Number) conteo.getSingleResult()).longValue();

        String ordenSql = columnas.stream().map(c -> c + " " + sentido + " NULLS LAST, ").collect(Collectors.joining());
        Query consulta = em.createNativeQuery(
                "SELECT *" + filtro + " ORDER BY " + ordenSql + "id " + sentido + " LIMIT :tamano OFFSET :desde", Usuario.class);
        valores.forEach(consulta::setParameter);
        consulta.setParameter("tamano", tamano);
        consulta.setParameter("desde", (long) pagina * tamano);
        @SuppressWarnings("unchecked")
        List<Usuario> contenido = consulta.getResultList();
        return new Pagina(contenido, total);
    }

    @Transactional(readOnly = true)
    public Resumen resumen() {
        Object[] fila = (Object[]) em.createNativeQuery("""
                SELECT count(*),
                       count(*) FILTER (WHERE rol = 'PSIQUIATRA' AND verificado_admin IS NOT TRUE),
                       count(*) FILTER (WHERE rol = 'PSIQUIATRA' AND verificado_admin IS TRUE),
                       count(*) FILTER (WHERE rol = 'PACIENTE')
                FROM usuario
                """).getSingleResult();
        return new Resumen(((Number) fila[0]).longValue(), ((Number) fila[1]).longValue(),
                ((Number) fila[2]).longValue(), ((Number) fila[3]).longValue());
    }
}
