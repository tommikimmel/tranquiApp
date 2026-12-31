package com.tranqui.identidad.datos;

import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Acceso JDBC a la tabla {@code usuario} (Fase 9, I2a), replicando las consultas
 * de {@code UsuarioRepository} con control de concurrencia optimista sobre {@code version}.
 */
@Repository
public class Usuarios {

    public static final String COLUMNAS = """
            id, version, email, password, rol, fecha_registro, email_verificado,
            codigo_verificacion, codigo_verificacion_expires_at, reset_password_code,
            reset_password_expires_at, must_change_password, terminos_aceptados_en,
            perfil_completo, cuenta_eliminada, anonimizado_en, notificaciones_email_habilitadas,
            recibir_novedades, nombre, apellido, telefono, sexo, fecha_nacimiento,
            tipo_documento, numero_documento, dni, cuil, direccion, foto_url,
            domicilio_calle, domicilio_numero, domicilio_piso, domicilio_dpto,
            domicilio_codigo_postal, domicilio_localidad, domicilio_provincia, domicilio_pais,
            obra_social, num_afiliado, datos_ofuscado, credencial_cod_entidad,
            credencial_pan, credencial_plan, credencial_token, verificado_admin,
            profession, license_type, license_number, license_jurisdiction,
            license_document_url, license_verified_at, license_verified_by, tax_id_type,
            tax_id, legal_name, iva_condition_id, fiscal_address
            """;

    private final JdbcTemplate jdbc;

    private final RowMapper<Usuario> mapeo = (rs, rowNum) -> new Usuario(
            rs.getLong("id"),
            rs.getInt("version"),
            rs.getString("email"),
            rs.getString("password"),
            rs.getString("rol"),
            rs.getTimestamp("fecha_registro") != null ? rs.getTimestamp("fecha_registro").toLocalDateTime() : null,
            rs.getObject("email_verificado", Boolean.class),
            rs.getString("codigo_verificacion"),
            rs.getTimestamp("codigo_verificacion_expires_at") != null ? rs.getTimestamp("codigo_verificacion_expires_at").toLocalDateTime() : null,
            rs.getString("reset_password_code"),
            rs.getTimestamp("reset_password_expires_at") != null ? rs.getTimestamp("reset_password_expires_at").toLocalDateTime() : null,
            rs.getBoolean("must_change_password"),
            rs.getTimestamp("terminos_aceptados_en") != null ? rs.getTimestamp("terminos_aceptados_en").toLocalDateTime() : null,
            rs.getObject("perfil_completo", Boolean.class),
            rs.getObject("cuenta_eliminada", Boolean.class),
            rs.getTimestamp("anonimizado_en") != null ? rs.getTimestamp("anonimizado_en").toLocalDateTime() : null,
            rs.getObject("notificaciones_email_habilitadas", Boolean.class),
            rs.getObject("recibir_novedades", Boolean.class),
            rs.getString("nombre"),
            rs.getString("apellido"),
            rs.getString("telefono"),
            rs.getString("sexo"),
            rs.getDate("fecha_nacimiento") != null ? rs.getDate("fecha_nacimiento").toLocalDate() : null,
            rs.getString("tipo_documento"),
            rs.getObject("numero_documento", Integer.class),
            rs.getString("dni"),
            rs.getObject("cuil", Long.class),
            rs.getString("direccion"),
            rs.getString("foto_url"),
            rs.getString("domicilio_calle"),
            rs.getString("domicilio_numero"),
            rs.getString("domicilio_piso"),
            rs.getString("domicilio_dpto"),
            rs.getString("domicilio_codigo_postal"),
            rs.getString("domicilio_localidad"),
            rs.getString("domicilio_provincia"),
            rs.getString("domicilio_pais"),
            rs.getString("obra_social"),
            rs.getString("num_afiliado"),
            rs.getString("datos_ofuscado"),
            rs.getObject("credencial_cod_entidad", Integer.class),
            rs.getString("credencial_pan"),
            rs.getString("credencial_plan"),
            rs.getString("credencial_token"),
            rs.getObject("verificado_admin", Boolean.class),
            rs.getString("profession"),
            rs.getString("license_type"),
            rs.getString("license_number"),
            rs.getString("license_jurisdiction"),
            rs.getString("license_document_url"),
            rs.getTimestamp("license_verified_at") != null ? rs.getTimestamp("license_verified_at").toLocalDateTime() : null,
            rs.getString("license_verified_by"),
            rs.getString("tax_id_type"),
            rs.getString("tax_id"),
            rs.getString("legal_name"),
            rs.getObject("iva_condition_id", Integer.class),
            rs.getString("fiscal_address")
    );

    public Usuarios(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Usuario> buscarPorId(Long id) {
        if (id == null) {
            return Optional.empty();
        }
        List<Usuario> r = jdbc.query("SELECT " + COLUMNAS + " FROM usuario WHERE id = ?", mapeo, id);
        return r.isEmpty() ? Optional.empty() : Optional.of(r.get(0));
    }

    public Optional<Usuario> buscarPorEmail(String email) {
        if (email == null || email.isBlank()) {
            return Optional.empty();
        }
        List<Usuario> r = jdbc.query(
                "SELECT " + COLUMNAS + " FROM usuario WHERE LOWER(email) = LOWER(TRIM(?))",
                mapeo, email
        );
        return r.isEmpty() ? Optional.empty() : Optional.of(r.get(0));
    }

    /** Como {@link #buscarPorEmail}, pero toma la fila: otro pedido sobre la misma cuenta espera a esta transacción. */
    public Optional<Usuario> bloquearPorEmail(String email) {
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario WHERE LOWER(email) = LOWER(TRIM(?)) FOR UPDATE",
                mapeo, email).stream().findFirst();
    }

    /**
     * Va antes de quitar un administrador: falla si {@code id} es el único activo. Toma las filas de todos, así dos
     * pedidos a la vez no se quitan entre sí. Solo sirve dentro de la transacción que hace el cambio.
     */
    public void exigirOtroAdmin(Long id) {
        List<Long> admins = jdbc.queryForList(
                "SELECT id FROM usuario WHERE rol = 'ADMIN' AND cuenta_eliminada IS NOT TRUE ORDER BY id FOR UPDATE", Long.class);
        if (admins.equals(List.of(id))) {
            throw new IllegalStateException("Es el único administrador: antes tiene que haber otro.");
        }
    }

    public List<Usuario> todos() {
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario ORDER BY id ASC", mapeo);
    }

    public List<Usuario> paginados(int pagina, int tamanio) {
        int offset = Math.max(0, pagina) * tamanio;
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario ORDER BY id ASC LIMIT ? OFFSET ?", mapeo, tamanio, offset);
    }

    /** Columnas por las que el administrador puede ordenar. Lo que llega del pedido solo elige una de esta lista. */
    private static final Map<String, List<String>> ORDENES = Map.of(
            "usuario", List.of("LOWER(nombre) COLLATE \"es-x-icu\"", "LOWER(apellido) COLLATE \"es-x-icu\""),
            "email", List.of("LOWER(email)"),
            "registro", List.of("fecha_registro"));

    private static final Map<String, String> DIRECCIONES = Map.of("asc", "ASC", "desc", "DESC");

    private static final Map<String, String> ESTADOS = Map.of(
            "PENDIENTE", "rol = 'PSIQUIATRA' AND verificado_admin IS NOT TRUE",
            "VERIFICADO", "rol = 'PSIQUIATRA' AND verificado_admin IS TRUE");

    // El rol se busca por el código y por el nombre que ve el administrador.
    private static final String TEXTO_BUSCABLE = """
            LOWER(CONCAT_WS(' ', nombre, apellido, email, rol,
                CASE rol WHEN 'PSIQUIATRA' THEN 'profesional' WHEN 'ADMIN' THEN 'administrador' END))""";

    public record Pagina(List<Usuario> contenido, long total) {}

    public record Resumen(long total, long pendientes, long profesionalesVerificados, long pacientes) {}

    /** Página del listado del administrador, sin las cuentas eliminadas. {@code buscar}, {@code rol} y {@code estado} vacíos no filtran. */
    @Transactional(readOnly = true)
    public Pagina paginaAdmin(String buscar, String rol, String estado, String orden, String direccion, int pagina, int tamano) {
        List<String> columnas = ORDENES.get(orden);
        String sentido = DIRECCIONES.get(direccion);
        if (columnas == null || sentido == null) {
            throw new IllegalArgumentException("Orden inválido");
        }
        StringBuilder filtro = new StringBuilder(" FROM usuario WHERE cuenta_eliminada IS NOT TRUE");
        List<Object> valores = new ArrayList<>();
        if (!buscar.isBlank()) {
            filtro.append(" AND STRPOS(").append(TEXTO_BUSCABLE).append(", LOWER(?)) > 0");
            valores.add(buscar.trim());
        }
        if (!rol.isBlank()) {
            filtro.append(" AND rol = ?");
            valores.add(rol);
        }
        if (!estado.isBlank()) {
            String condicion = ESTADOS.get(estado);
            if (condicion == null) {
                throw new IllegalArgumentException("Estado inválido");
            }
            filtro.append(" AND ").append(condicion);
        }
        Long total = jdbc.queryForObject("SELECT count(*)" + filtro, Long.class, valores.toArray());

        String ordenSql = columnas.stream().map(c -> c + " " + sentido + " NULLS LAST, ").collect(Collectors.joining());
        valores.add(tamano);
        valores.add((long) pagina * tamano);
        List<Usuario> contenido = jdbc.query(
                "SELECT " + COLUMNAS + filtro + " ORDER BY " + ordenSql + "id " + sentido + " LIMIT ? OFFSET ?",
                mapeo, valores.toArray());
        return new Pagina(contenido, total != null ? total : 0);
    }

    public Resumen resumen() {
        return jdbc.queryForObject("""
                SELECT count(*),
                       count(*) FILTER (WHERE rol = 'PSIQUIATRA' AND verificado_admin IS NOT TRUE),
                       count(*) FILTER (WHERE rol = 'PSIQUIATRA' AND verificado_admin IS TRUE),
                       count(*) FILTER (WHERE rol = 'PACIENTE')
                FROM usuario
                WHERE cuenta_eliminada IS NOT TRUE
                """, (rs, n) -> new Resumen(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4)));
    }

    public List<Usuario> buscarPorRol(String rol) {
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario WHERE rol = ? ORDER BY id ASC", mapeo, rol);
    }

    public List<Usuario> buscarPorRolPaginados(String rol, int pagina, int tamanio) {
        int offset = Math.max(0, pagina) * tamanio;
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario WHERE rol = ? ORDER BY id ASC LIMIT ? OFFSET ?",
                mapeo, rol, tamanio, offset);
    }

    public List<Usuario> buscarSuscriptores(int pagina, int tamanio) {
        int offset = Math.max(0, pagina) * tamanio;
        return jdbc.query("SELECT " + COLUMNAS + " FROM usuario WHERE rol = 'PSIQUIATRA' OR (profession IS NOT NULL AND TRIM(profession) != '') ORDER BY id ASC LIMIT ? OFFSET ?",
                mapeo, tamanio, offset);
    }

    /** Carga inicial: inserta con el id y versión explícitos del monolito. */
    @Transactional
    public void insertar(Usuario u) {
        jdbc.update("""
                INSERT INTO usuario (
                    id, version, email, password, rol, fecha_registro, email_verificado,
                    codigo_verificacion, codigo_verificacion_expires_at, reset_password_code,
                    reset_password_expires_at, must_change_password, terminos_aceptados_en,
                    perfil_completo, cuenta_eliminada, anonimizado_en, notificaciones_email_habilitadas,
                    recibir_novedades, nombre, apellido, telefono, sexo, fecha_nacimiento,
                    tipo_documento, numero_documento, dni, cuil, direccion, foto_url,
                    domicilio_calle, domicilio_numero, domicilio_piso, domicilio_dpto,
                    domicilio_codigo_postal, domicilio_localidad, domicilio_provincia, domicilio_pais,
                    obra_social, num_afiliado, datos_ofuscado, credencial_cod_entidad,
                    credencial_pan, credencial_plan, credencial_token, verificado_admin,
                    profession, license_type, license_number, license_jurisdiction,
                    license_document_url, license_verified_at, license_verified_by, tax_id_type,
                    tax_id, legal_name, iva_condition_id, fiscal_address
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?
                )
                """,
                u.id(),
                u.version() != null ? u.version() : 0,
                u.emailNormalizado(),
                u.password(),
                u.rol(),
                u.fechaRegistro() != null ? Timestamp.valueOf(u.fechaRegistro()) : Timestamp.valueOf(LocalDateTime.now()),
                u.emailVerificado() != null ? u.emailVerificado() : false,
                u.codigoVerificacion(),
                u.codigoVerificacionExpiresAt() != null ? Timestamp.valueOf(u.codigoVerificacionExpiresAt()) : null,
                u.resetPasswordCode(),
                u.resetPasswordExpiresAt() != null ? Timestamp.valueOf(u.resetPasswordExpiresAt()) : null,
                u.mustChangePassword(),
                u.terminosAceptadosEn() != null ? Timestamp.valueOf(u.terminosAceptadosEn()) : null,
                u.perfilCompleto(),
                u.cuentaEliminada() != null ? u.cuentaEliminada() : false,
                u.anonimizadoEn() != null ? Timestamp.valueOf(u.anonimizadoEn()) : null,
                u.notificacionesEmailHabilitadas() != null ? u.notificacionesEmailHabilitadas() : true,
                u.recibirNovedades() != null ? u.recibirNovedades() : true,
                u.nombre(),
                u.apellido(),
                u.telefono(),
                u.sexo(),
                u.fechaNacimiento() != null ? Date.valueOf(u.fechaNacimiento()) : null,
                u.tipoDocumento(),
                u.numeroDocumento(),
                u.dni(),
                u.cuil(),
                u.direccion(),
                u.fotoUrl(),
                u.domicilioCalle(),
                u.domicilioNumero(),
                u.domicilioPiso(),
                u.domicilioDpto(),
                u.domicilioCodigoPostal(),
                u.domicilioLocalidad(),
                u.domicilioProvincia(),
                u.domicilioPais(),
                u.obraSocial(),
                u.numAfiliado(),
                u.datosOfuscado(),
                u.credencialCodEntidad(),
                u.credencialPan(),
                u.credencialPlan(),
                u.credencialToken(),
                u.verificadoAdmin(),
                u.profession(),
                u.licenseType(),
                u.licenseNumber(),
                u.licenseJurisdiction(),
                u.licenseDocumentUrl(),
                u.licenseVerifiedAt() != null ? Timestamp.valueOf(u.licenseVerifiedAt()) : null,
                u.licenseVerifiedBy(),
                u.taxIdType(),
                u.taxId(),
                u.legalName(),
                u.ivaConditionId(),
                u.fiscalAddress()
        );
    }

    /** Los textos no pueden superar el largo de su columna: se avisa cuál, en vez de fallar en la base. */
    public static void validarLargos(Usuario u) {
        List<String> errores = new ArrayList<>();
        largo(errores, "el mail", u.email(), 150);
        largo(errores, "el nombre", u.nombre(), 100);
        largo(errores, "el apellido", u.apellido(), 100);
        largo(errores, "el teléfono", u.telefono(), 30);
        largo(errores, "el sexo", u.sexo(), 10);
        largo(errores, "el tipo de documento", u.tipoDocumento(), 20);
        largo(errores, "el DNI", u.dni(), 20);
        largo(errores, "la dirección", u.direccion(), 255);
        largo(errores, "la calle", u.domicilioCalle(), 50);
        largo(errores, "el número del domicilio", u.domicilioNumero(), 6);
        largo(errores, "el piso", u.domicilioPiso(), 2);
        largo(errores, "el departamento", u.domicilioDpto(), 3);
        largo(errores, "el código postal", u.domicilioCodigoPostal(), 8);
        largo(errores, "la localidad", u.domicilioLocalidad(), 200);
        largo(errores, "la provincia", u.domicilioProvincia(), 200);
        largo(errores, "el país", u.domicilioPais(), 45);
        largo(errores, "la obra social", u.obraSocial(), 100);
        largo(errores, "el número de afiliado", u.numAfiliado(), 50);
        largo(errores, "el dato ofuscado", u.datosOfuscado(), 10);
        largo(errores, "el número de la credencial", u.credencialPan(), 50);
        largo(errores, "el plan de la credencial", u.credencialPlan(), 50);
        largo(errores, "el token de la credencial", u.credencialToken(), 50);
        largo(errores, "la profesión", u.profession(), 30);
        largo(errores, "el tipo de matrícula", u.licenseType(), 20);
        largo(errores, "el número de matrícula", u.licenseNumber(), 50);
        largo(errores, "la jurisdicción de la matrícula", u.licenseJurisdiction(), 100);
        largo(errores, "el tipo de identificación fiscal", u.taxIdType(), 20);
        largo(errores, "la identificación fiscal", u.taxId(), 30);
        largo(errores, "la razón social", u.legalName(), 200);
        largo(errores, "el domicilio fiscal", u.fiscalAddress(), 255);
        if (!errores.isEmpty()) {
            throw new IllegalArgumentException("Datos inválidos: " + String.join("; ", errores) + ".");
        }
    }

    private static void largo(List<String> errores, String campo, String valor, int maximo) {
        if (valor != null && valor.codePointCount(0, valor.length()) > maximo) {
            errores.add(campo + " no puede superar los " + maximo + " caracteres");
        }
    }

    /** Anidada: si el mail ya existe se deshace solo el alta, y quien llama puede releer la cuenta en su transacción. */
    @Transactional(propagation = Propagation.NESTED)
    public Long insertarNuevo(Usuario u) {
        validarLargos(u);
        Long id = jdbc.queryForObject("SELECT nextval('usuario_id_seq')", Long.class);
        Usuario nuevo = new Usuario(
                id,
                u.version() != null ? u.version() : 0,
                u.email(),
                u.password(),
                u.rol(),
                u.fechaRegistro() != null ? u.fechaRegistro() : LocalDateTime.now(),
                u.emailVerificado(),
                u.codigoVerificacion(),
                u.codigoVerificacionExpiresAt(),
                u.resetPasswordCode(),
                u.resetPasswordExpiresAt(),
                u.mustChangePassword(),
                u.terminosAceptadosEn(),
                u.perfilCompleto(),
                u.cuentaEliminada(),
                u.anonimizadoEn(),
                u.notificacionesEmailHabilitadas(),
                u.recibirNovedades(),
                u.nombre(),
                u.apellido(),
                u.telefono(),
                u.sexo(),
                u.fechaNacimiento(),
                u.tipoDocumento(),
                u.numeroDocumento(),
                u.dni(),
                u.cuil(),
                u.direccion(),
                u.fotoUrl(),
                u.domicilioCalle(),
                u.domicilioNumero(),
                u.domicilioPiso(),
                u.domicilioDpto(),
                u.domicilioCodigoPostal(),
                u.domicilioLocalidad(),
                u.domicilioProvincia(),
                u.domicilioPais(),
                u.obraSocial(),
                u.numAfiliado(),
                u.datosOfuscado(),
                u.credencialCodEntidad(),
                u.credencialPan(),
                u.credencialPlan(),
                u.credencialToken(),
                u.verificadoAdmin(),
                u.profession(),
                u.licenseType(),
                u.licenseNumber(),
                u.licenseJurisdiction(),
                u.licenseDocumentUrl(),
                u.licenseVerifiedAt(),
                u.licenseVerifiedBy(),
                u.taxIdType(),
                u.taxId(),
                u.legalName(),
                u.ivaConditionId(),
                u.fiscalAddress()
        );
        insertar(nuevo);
        return id;
    }

    /**
     * Actualiza el usuario con control de versión optimista.
     * Incrementa {@code version} en 1 y falla si la versión en la base difiere.
     */
    @Transactional
    public Usuario actualizar(Usuario u) {
        validarLargos(u);
        int filas = jdbc.update("""
                UPDATE usuario SET
                    version = version + 1,
                    email = ?,
                    password = ?,
                    rol = ?,
                    fecha_registro = ?,
                    email_verificado = ?,
                    codigo_verificacion = ?,
                    codigo_verificacion_expires_at = ?,
                    reset_password_code = ?,
                    reset_password_expires_at = ?,
                    must_change_password = ?,
                    terminos_aceptados_en = ?,
                    perfil_completo = ?,
                    cuenta_eliminada = ?,
                    anonimizado_en = ?,
                    notificaciones_email_habilitadas = ?,
                    recibir_novedades = ?,
                    nombre = ?,
                    apellido = ?,
                    telefono = ?,
                    sexo = ?,
                    fecha_nacimiento = ?,
                    tipo_documento = ?,
                    numero_documento = ?,
                    dni = ?,
                    cuil = ?,
                    direccion = ?,
                    foto_url = ?,
                    domicilio_calle = ?,
                    domicilio_numero = ?,
                    domicilio_piso = ?,
                    domicilio_dpto = ?,
                    domicilio_codigo_postal = ?,
                    domicilio_localidad = ?,
                    domicilio_provincia = ?,
                    domicilio_pais = ?,
                    obra_social = ?,
                    num_afiliado = ?,
                    datos_ofuscado = ?,
                    credencial_cod_entidad = ?,
                    credencial_pan = ?,
                    credencial_plan = ?,
                    credencial_token = ?,
                    verificado_admin = ?,
                    profession = ?,
                    license_type = ?,
                    license_number = ?,
                    license_jurisdiction = ?,
                    license_document_url = ?,
                    license_verified_at = ?,
                    license_verified_by = ?,
                    tax_id_type = ?,
                    tax_id = ?,
                    legal_name = ?,
                    iva_condition_id = ?,
                    fiscal_address = ?
                WHERE id = ? AND version = ?
                """,
                u.emailNormalizado(),
                u.password(),
                u.rol(),
                u.fechaRegistro() != null ? Timestamp.valueOf(u.fechaRegistro()) : Timestamp.valueOf(LocalDateTime.now()),
                u.emailVerificado() != null ? u.emailVerificado() : false,
                u.codigoVerificacion(),
                u.codigoVerificacionExpiresAt() != null ? Timestamp.valueOf(u.codigoVerificacionExpiresAt()) : null,
                u.resetPasswordCode(),
                u.resetPasswordExpiresAt() != null ? Timestamp.valueOf(u.resetPasswordExpiresAt()) : null,
                u.mustChangePassword(),
                u.terminosAceptadosEn() != null ? Timestamp.valueOf(u.terminosAceptadosEn()) : null,
                u.perfilCompleto(),
                u.cuentaEliminada() != null ? u.cuentaEliminada() : false,
                u.anonimizadoEn() != null ? Timestamp.valueOf(u.anonimizadoEn()) : null,
                u.notificacionesEmailHabilitadas() != null ? u.notificacionesEmailHabilitadas() : true,
                u.recibirNovedades() != null ? u.recibirNovedades() : true,
                u.nombre(),
                u.apellido(),
                u.telefono(),
                u.sexo(),
                u.fechaNacimiento() != null ? Date.valueOf(u.fechaNacimiento()) : null,
                u.tipoDocumento(),
                u.numeroDocumento(),
                u.dni(),
                u.cuil(),
                u.direccion(),
                u.fotoUrl(),
                u.domicilioCalle(),
                u.domicilioNumero(),
                u.domicilioPiso(),
                u.domicilioDpto(),
                u.domicilioCodigoPostal(),
                u.domicilioLocalidad(),
                u.domicilioProvincia(),
                u.domicilioPais(),
                u.obraSocial(),
                u.numAfiliado(),
                u.datosOfuscado(),
                u.credencialCodEntidad(),
                u.credencialPan(),
                u.credencialPlan(),
                u.credencialToken(),
                u.verificadoAdmin(),
                u.profession(),
                u.licenseType(),
                u.licenseNumber(),
                u.licenseJurisdiction(),
                u.licenseDocumentUrl(),
                u.licenseVerifiedAt() != null ? Timestamp.valueOf(u.licenseVerifiedAt()) : null,
                u.licenseVerifiedBy(),
                u.taxIdType(),
                u.taxId(),
                u.legalName(),
                u.ivaConditionId(),
                u.fiscalAddress(),
                u.id(),
                u.version()
        );

        if (filas == 0) {
            throw new OptimisticLockingFailureException(
                    "Conflicto de versión optimista al actualizar usuario id=" + u.id() + " con versión " + u.version());
        }
        // Devuelve la fila como quedó: la versión ya subida. Los eventos usan esa versión + 1, igual que el monolito
        // (que publica después de saveAndFlush), así las copias no descartan el primer evento después del corte.
        return u.toBuilder().version((u.version() != null ? u.version() : 0) + 1).build();
    }

    /**
     * Abre una sesión y cierra la que hubiera: la cuenta tiene una sola. No sube la versión: no es un dato del usuario
     * ni viaja en los eventos.
     */
    @Transactional
    public String nuevaSesion(Long id) {
        String sesion = UUID.randomUUID().toString();
        jdbc.update("UPDATE usuario SET sesion_id = ? WHERE id = ?", sesion, id);
        return sesion;
    }

    @Transactional
    public void cerrarSesion(Long id) {
        jdbc.update("UPDATE usuario SET sesion_id = NULL WHERE id = ?", id);
    }

    public boolean esSesionVigente(Long id, String sesion) {
        return !jdbc.queryForList("SELECT 1 FROM usuario WHERE id = ? AND sesion_id = ? AND cuenta_eliminada IS NOT TRUE",
                id, sesion).isEmpty();
    }

    public long cantidad() {
        Long n = jdbc.queryForObject("SELECT count(*) FROM usuario", Long.class);
        return n != null ? n : 0;
    }

    @Transactional
    public void ajustarSecuencia() {
        jdbc.queryForObject("SELECT setval('usuario_id_seq', GREATEST((SELECT COALESCE(MAX(id), 0) FROM usuario), 1))",
                Long.class);
    }
}
