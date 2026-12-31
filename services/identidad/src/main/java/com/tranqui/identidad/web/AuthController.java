package com.tranqui.identidad.web;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.CodigoVerificacionGeneradoData;
import com.tranqui.eventos.data.PerfilProfesionalData;
import com.tranqui.eventos.data.UsuarioRegistradoData;
import com.tranqui.eventos.jwt.EmisorJwtUsuario;
import com.tranqui.eventos.outbox.OutboxPublisher;
import com.tranqui.identidad.cuenta.AccountService;
import com.tranqui.identidad.cuenta.DatosPersonales;
import com.tranqui.identidad.cuenta.ImageUtils;
import com.tranqui.identidad.datos.Consentimientos;
import com.tranqui.identidad.datos.PerfilesRegistro;
import com.tranqui.identidad.datos.RegistrosPendientes;
import com.tranqui.identidad.datos.Usuario;
import com.tranqui.identidad.datos.Usuarios;
import com.tranqui.identidad.novedades.NovedadesService;
import com.tranqui.identidad.seguridad.FiltroAutenticacionUsuario;
import com.tranqui.identidad.seguridad.GoogleAuthService;
import com.tranqui.identidad.web.dto.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String REGISTRO_VENCIDO = "El registro venció. Volvé a registrarte para recibir un código nuevo.";

    private final Usuarios usuarios;
    private final PerfilesRegistro perfilesRegistro;
    private final RegistrosPendientes registrosPendientes;
    private final AccountService accountService;
    private final GoogleAuthService googleAuthService;
    private final EmisorJwtUsuario emisorJwtUsuario;
    private final PasswordEncoder passwordEncoder;
    private final OutboxPublisher outboxPublisher;
    private final Environment env;
    private final NovedadesService novedadesService;
    private final Consentimientos consentimientos;
    private final String clientId;
    private final SecureRandom secureRandom = new SecureRandom();

    public AuthController(
            Usuarios usuarios,
            PerfilesRegistro perfilesRegistro,
            RegistrosPendientes registrosPendientes,
            AccountService accountService,
            GoogleAuthService googleAuthService,
            EmisorJwtUsuario emisorJwtUsuario,
            PasswordEncoder passwordEncoder,
            OutboxPublisher outboxPublisher,
            Environment env,
            NovedadesService novedadesService,
            Consentimientos consentimientos,
            @Value("${google.client-id:dummy-client-id}") String clientId) {
        this.usuarios = usuarios;
        this.perfilesRegistro = perfilesRegistro;
        this.registrosPendientes = registrosPendientes;
        this.accountService = accountService;
        this.googleAuthService = googleAuthService;
        this.emisorJwtUsuario = emisorJwtUsuario;
        this.passwordEncoder = passwordEncoder;
        this.outboxPublisher = outboxPublisher;
        this.env = env;
        this.novedadesService = novedadesService;
        this.consentimientos = consentimientos;
        this.clientId = clientId;
    }

    private static String trimToNull(String value, int maxLen) {
        String trimmed = value != null ? value.trim() : null;
        if (trimmed == null || trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > maxLen) {
            throw new IllegalArgumentException("Uno de los campos de la dirección de atención supera el largo máximo permitido (" + maxLen + " caracteres).");
        }
        return trimmed;
    }

    private Usuario usuarioAutenticado(HttpServletRequest request) {
        Object attr = request.getAttribute(FiltroAutenticacionUsuario.ATRIBUTO_USUARIO);
        if (attr instanceof Usuario u) {
            return u;
        }
        return null;
    }

    private void agregarCookieSesion(HttpServletResponse response, String token, long maxAgeSegundos, boolean esMockGoogle) {
        boolean isDev = Arrays.asList(env.getActiveProfiles()).contains("dev");
        boolean lax = isDev || "dummy-client-id".equals(clientId) || esMockGoogle;
        boolean secure = !lax;
        String sameSite = lax ? "Lax" : "Strict";

        ResponseCookie cookie = ResponseCookie.from("SESSION-TOKEN", token != null ? token : "")
                .httpOnly(true)
                .secure(secure)
                .path("/")
                .maxAge(maxAgeSegundos)
                .sameSite(sameSite)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    /** Abre la única sesión de la cuenta: la anterior, en cualquier dispositivo, deja de valer. */
    private void iniciarSesion(HttpServletResponse response, Usuario usuario, boolean esMockGoogle) {
        String token = emisorJwtUsuario.emitir(usuario.email(), usuario.rol(), usuario.nombre(), usuario.id(),
                usuarios.nuevaSesion(usuario.id()));
        agregarCookieSesion(response, token, 7 * 24 * 60 * 60, esMockGoogle);
    }

    public static UserResponseDto toUserResponseDto(Usuario u) {
        UserResponseDto dto = new UserResponseDto(
                u.id(),
                u.nombre(),
                u.email(),
                u.rol(),
                u.telefono(),
                u.isPerfilCompleto(),
                u.terminosAceptadosEn() == null,
                u.mustChangePassword()
        );
        dto.setProfession(u.profession());
        dto.setCanPrescribe(u.isCanPrescribe());
        dto.setVerificadoAdmin(u.verificadoAdmin());
        dto.setLicenseVerifiedAt(u.licenseVerifiedAt());
        return dto;
    }

    @Transactional
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequestDto dto) {
        String emailClean = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        String emailRegex = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$";
        if (emailClean.isEmpty() || !emailClean.matches(emailRegex)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El formato del email es inválido.");
        }

        String rol = dto.getRol() != null ? dto.getRol().trim().toUpperCase() : "";
        if (!"PACIENTE".equals(rol) && !"PSIQUIATRA".equals(rol)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El rol debe ser PACIENTE o PSIQUIATRA.");
        }

        String rawPass = dto.getPassword();
        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La contraseña debe tener al menos 8 caracteres, incluir al menos una letra mayúscula, una minúscula y un número.");
        }

        Usuario existente = usuarios.bloquearPorEmail(emailClean).orElse(null);
        if (existente != null && !existente.sinDuenio()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El email ya está registrado");
        }

        if (!Boolean.TRUE.equals(dto.getAceptaTerminos())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Debés aceptar los términos y condiciones para registrarte.");
        }

        if (dto.getFotoUrl() != null && ImageUtils.decodedByteSize(dto.getFotoUrl()) > 3L * 1024 * 1024) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La foto de perfil es demasiado grande (máx. 3MB). Elegí una imagen más liviana.");
        }

        String domicilioAtencionTrim = dto.getDomicilioAtencion() != null ? dto.getDomicilioAtencion().trim() : null;
        if (domicilioAtencionTrim != null && !domicilioAtencionTrim.isEmpty()
                && (domicilioAtencionTrim.length() < 8 || domicilioAtencionTrim.length() > 140)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(
                    "El domicilio de atención debe tener entre 8 y 140 caracteres. Usá el buscador de direcciones y elegí una sugerencia en vez de pegar la dirección completa.");
        }

        boolean presencial = Boolean.TRUE.equals(dto.getOfrecePresencial());
        dto.setDomicilioAtencion(domicilioAtencionTrim);
        dto.setDomicilioAtencionTorre(presencial ? trimToNull(dto.getDomicilioAtencionTorre(), 50) : null);
        dto.setDomicilioAtencionPiso(presencial ? trimToNull(dto.getDomicilioAtencionPiso(), 20) : null);
        dto.setDomicilioAtencionDepto(presencial ? trimToNull(dto.getDomicilioAtencionDepto(), 20) : null);
        dto.setDomicilioAtencionBarrio(presencial ? trimToNull(dto.getDomicilioAtencionBarrio(), 100) : null);
        dto.setEmail(emailClean);
        dto.setRol(rol);
        dto.setPassword(passwordEncoder.encode(rawPass));

        Usuario datos = completar(Usuario.builder().email(emailClean).build(), dto);
        DatosPersonales.validar(datos, null);
        Usuarios.validarLargos(datos);

        String codigoVerificacion = String.format("%06d", secureRandom.nextInt(1000000));
        LocalDateTime expiresAt = LocalDateTime.now().plusMinutes(15);

        Usuario guardado;
        if (existente != null) {
            // La cuenta de la reserva no se toca hasta que se verifique el mail (ver verifyEmail).
            RegistrosPendientes.Pendiente enCurso = registrosPendientes.buscar(existente.id())
                    .filter(p -> !p.vencido()).orElse(null);
            if (enCurso != null && !passwordEncoder.matches(rawPass, enCurso.datos().getPassword())) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(
                        "Ya hay un registro en curso con ese mail. Revisá tu correo o, si no fuiste vos, volvé a probar en 15 minutos.");
            }
            RegistrosPendientes.Pendiente pendiente = new RegistrosPendientes.Pendiente(dto,
                    enCurso != null ? enCurso.creadoEn() : LocalDateTime.now());
            registrosPendientes.guardar(existente.id(), pendiente);
            guardado = usuarios.actualizar(existente.toBuilder()
                    .codigoVerificacion(codigoVerificacion)
                    .codigoVerificacionExpiresAt(pendiente.venceEn())
                    .build());
        } else {
            Long id;
            try {
                id = usuarios.insertarNuevo(datos.toBuilder()
                        .emailVerificado(false)
                        .codigoVerificacion(codigoVerificacion)
                        .codigoVerificacionExpiresAt(expiresAt)
                        .terminosAceptadosEn(LocalDateTime.now())
                        .fechaRegistro(LocalDateTime.now())
                        .cuentaEliminada(false)
                        .notificacionesEmailHabilitadas(true)
                        .recibirNovedades(true)
                        .build());
            } catch (DuplicateKeyException e) {
                throw new IllegalArgumentException("El email ya está registrado");
            }
            guardado = usuarios.buscarPorId(id)
                    .orElseThrow(() -> new IllegalStateException("Usuario registrado no encontrado: " + id));
            altaRegistrada(guardado, dto);
        }

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                "usuario",
                String.valueOf(guardado.id()),
                guardado.aggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        guardado.id(),
                        guardado.email(),
                        codigoVerificacion,
                        "REGISTRO",
                        dto.getNombre()
                )
        );

        Map<String, Object> response = new HashMap<>();
        response.put("message", "Registro exitoso. Se envió un código de verificación a tu correo.");
        response.put("email", emailClean);
        response.put("requiresVerification", true);
        return ResponseEntity.ok(response);
    }

    /** Los datos del registro sobre {@code base}: lo que el registro no trae queda como estaba. */
    private static Usuario completar(Usuario base, RegisterRequestDto dto) {
        String tel = dto.getTelefono();
        if (tel != null && !tel.trim().isEmpty() && !tel.trim().startsWith("+54")) {
            tel = "+54 " + tel.trim();
        }

        String profession = dto.getProfession() != null ? dto.getProfession() : ("PSIQUIATRA".equals(dto.getRol()) ? "psiquiatra" : null);
        String licenseType = dto.getLicenseType() != null ? dto.getLicenseType() : dto.getMatriculaTipo();
        String licenseNumber = dto.getLicenseNumber() != null ? dto.getLicenseNumber()
                : (dto.getMatricula() != null ? dto.getMatricula() : (dto.getMatriculaNumero() != null ? String.valueOf(dto.getMatriculaNumero()) : null));
        String licenseJurisdiction = dto.getLicenseJurisdiction() != null ? dto.getLicenseJurisdiction() : dto.getMatriculaProvincia();
        String taxIdType = dto.getTaxIdType() != null ? dto.getTaxIdType() : "CUIT";
        String taxId = dto.getTaxId() != null ? dto.getTaxId() : dto.getCuit();
        String legalName = dto.getLegalName() != null ? dto.getLegalName()
                : (dto.getNombre() + " " + (dto.getApellido() != null ? dto.getApellido() : "")).trim();
        Integer ivaConditionId = dto.getIvaConditionId() != null ? dto.getIvaConditionId() : 6;
        String fiscalAddress = dto.getFiscalAddress() != null ? dto.getFiscalAddress() : dto.getDomicilioAtencion();
        Boolean verificadoAdmin = "PACIENTE".equals(dto.getRol()) && profession == null ? true : null;

        return base.toBuilder()
                .password(dto.getPassword())
                .rol(dto.getRol())
                .nombre(dto.getNombre())
                .apellido(dto.getApellido())
                .sexo(o(dto.getSexo(), base.sexo()))
                .fechaNacimiento(o(dto.getFechaNacimiento(), base.fechaNacimiento()))
                .tipoDocumento(o(dto.getTipoDocumento(), base.tipoDocumento()))
                .numeroDocumento(o(dto.getNumeroDocumento(), base.numeroDocumento()))
                .cuil(o(dto.getCuil(), base.cuil()))
                .telefono(o(tel, base.telefono()))
                .obraSocial(o(dto.getObraSocial(), base.obraSocial()))
                .numAfiliado(o(dto.getNumAfiliado(), base.numAfiliado()))
                .fotoUrl(o(dto.getFotoUrl(), base.fotoUrl()))
                .profession(profession)
                .licenseType(licenseType)
                .licenseNumber(licenseNumber)
                .licenseJurisdiction(licenseJurisdiction)
                .licenseDocumentUrl(dto.getLicenseDocumentUrl())
                .taxIdType(taxIdType)
                .taxId(taxId)
                .legalName(legalName)
                .ivaConditionId(ivaConditionId)
                .fiscalAddress(fiscalAddress)
                .verificadoAdmin(verificadoAdmin)
                .perfilCompleto(true)
                .build();
    }

    private static <T> T o(T nuevo, T actual) {
        return nuevo != null ? nuevo : actual;
    }

    /** Guarda el perfil del profesional y avisa el alta a los demás servicios. */
    private void altaRegistrada(Usuario guardado, RegisterRequestDto dto) {
        if ("PSIQUIATRA".equals(guardado.rol())) {
            PerfilProfesionalData perfilData = new PerfilProfesionalData(
                    null,
                    dto.getDomicilioAtencion(),
                    dto.getDomicilioLat(),
                    dto.getDomicilioLng(),
                    dto.getDomicilioAtencionTorre(),
                    dto.getDomicilioAtencionPiso(),
                    dto.getDomicilioAtencionDepto(),
                    dto.getDomicilioAtencionBarrio(),
                    dto.getMatricula(),
                    dto.getMatriculaTipo(),
                    dto.getMatriculaProvincia(),
                    dto.getMatriculaNumero(),
                    null,
                    null,
                    null,
                    null,
                    dto.getTitulo(),
                    dto.getSpecialty(),
                    dto.getCuit(),
                    null,
                    null,
                    Boolean.TRUE.equals(dto.getOfreceOnline()),
                    Boolean.TRUE.equals(dto.getOfrecePresencial()),
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null
            );
            perfilesRegistro.guardar(guardado.id(), perfilData);
        }

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1,
                "usuario",
                String.valueOf(guardado.id()),
                guardado.aggregateVersion(),
                new UsuarioRegistradoData(
                        guardado.id(),
                        guardado.email(),
                        guardado.nombre(),
                        guardado.apellido(),
                        guardado.rol()
                )
        );
        accountService.permisoAnalisisDelAlta(guardado, dto.getAceptaAnalisis());
    }

    @Transactional
    @PostMapping("/verify-email")
    public ResponseEntity<?> verifyEmail(@RequestBody VerifyEmailDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarios.bloquearPorEmail(cleanEmail).orElse(null);

        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Usuario no encontrado.");
        }

        if (Boolean.TRUE.equals(usuario.emailVerificado())) {
            return ResponseEntity.ok("Tu email ya está verificado.");
        }

        if (usuario.codigoVerificacion() == null || !usuario.codigoVerificacion().equals(dto.getCodigo() != null ? dto.getCodigo().trim() : "")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de verificación incorrecto.");
        }

        if (usuario.codigoVerificacionExpiresAt() != null && LocalDateTime.now().isAfter(usuario.codigoVerificacionExpiresAt())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El código ha expirado. Solicitá uno nuevo.");
        }

        // Si mientras tanto la cuenta consiguió contraseña (recuperación por mail), el registro pendiente ya no vale.
        RegistrosPendientes.Pendiente pendiente = usuario.sinDuenio()
                ? registrosPendientes.buscar(usuario.id()).orElse(null) : null;
        if (pendiente != null && pendiente.vencido()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(REGISTRO_VENCIDO);
        }
        Usuario base = pendiente == null ? usuario : completar(usuario, pendiente.datos()).toBuilder()
                .terminosAceptadosEn(pendiente.creadoEn())
                .build();
        Usuario actualizado = usuarios.actualizar(base.toBuilder()
                .emailVerificado(true)
                .codigoVerificacion(null)
                .codigoVerificacionExpiresAt(null)
                .build());
        registrosPendientes.borrar(usuario.id());
        if (pendiente != null) {
            altaRegistrada(actualizado, pendiente.datos());
        }

        return ResponseEntity.ok("Email verificado correctamente. Ya podés iniciar sesión.");
    }

    @Transactional
    @PostMapping("/resend-code")
    public ResponseEntity<?> resendCode(@RequestBody VerifyEmailDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarios.bloquearPorEmail(cleanEmail).orElse(null);

        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Usuario no encontrado.");
        }

        if (Boolean.TRUE.equals(usuario.emailVerificado())) {
            return ResponseEntity.ok("Tu email ya está verificado.");
        }

        RegistrosPendientes.Pendiente pendiente = usuario.sinDuenio()
                ? registrosPendientes.buscar(usuario.id()).orElse(null) : null;
        if (pendiente != null && pendiente.vencido()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(REGISTRO_VENCIDO);
        }

        String nuevoCodigo = String.format("%06d", secureRandom.nextInt(1000000));
        Usuario actualizado = usuario.toBuilder()
                .codigoVerificacion(nuevoCodigo)
                .codigoVerificacionExpiresAt(pendiente != null ? pendiente.venceEn() : LocalDateTime.now().plusMinutes(15))
                .build();
        actualizado = usuarios.actualizar(actualizado);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                "usuario",
                String.valueOf(usuario.id()),
                actualizado.aggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        usuario.id(),
                        usuario.email(),
                        nuevoCodigo,
                        "EMAIL_VERIFICATION",
                        usuario.nombre()
                )
        );

        return ResponseEntity.ok("Código reenviado a tu correo.");
    }

    @Transactional
    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody ForgotPasswordDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarios.buscarPorEmail(cleanEmail).orElse(null);

        if (usuario == null) {
            return ResponseEntity.ok("Si el correo está registrado, recibirás las instrucciones en tu bandeja de entrada.");
        }

        String resetCode = String.format("%06d", secureRandom.nextInt(1000000));
        Usuario actualizado = usuario.toBuilder()
                .resetPasswordCode(resetCode)
                .resetPasswordExpiresAt(LocalDateTime.now().plusMinutes(15))
                .build();
        actualizado = usuarios.actualizar(actualizado);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                "usuario",
                String.valueOf(usuario.id()),
                actualizado.aggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        usuario.id(),
                        usuario.email(),
                        resetCode,
                        "PASSWORD_RESET",
                        usuario.nombre()
                )
        );

        return ResponseEntity.ok("Si el correo está registrado, recibirás las instrucciones en tu bandeja de entrada.");
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody ResetPasswordDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        String rawPass = dto.getNewPassword();

        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La nueva contraseña debe tener al menos 8 caracteres, incluir una letra mayúscula, una minúscula y un número.");
        }

        Usuario usuario = usuarios.buscarPorEmail(cleanEmail).orElse(null);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de recuperación inválido o expirado.");
        }

        if (usuario.resetPasswordCode() == null || !usuario.resetPasswordCode().equals(dto.getCodigo() != null ? dto.getCodigo().trim() : "")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de recuperación incorrecto.");
        }

        if (usuario.resetPasswordExpiresAt() != null && LocalDateTime.now().isAfter(usuario.resetPasswordExpiresAt())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El código de recuperación ha expirado. Solicitá uno nuevo.");
        }

        Usuario actualizado = usuario.toBuilder()
                .password(passwordEncoder.encode(rawPass))
                .resetPasswordCode(null)
                .resetPasswordExpiresAt(null)
                .build();
        usuarios.actualizar(actualizado);
        usuarios.cerrarSesion(usuario.id());

        return ResponseEntity.ok("Tu contraseña ha sido restablecida con éxito. Ya podés iniciar sesión.");
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequestDto loginRequestDto, HttpServletResponse response) {
        String cleanEmail = loginRequestDto.getEmail() != null ? loginRequestDto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarios.buscarPorEmail(cleanEmail).orElse(null);

        // Con el registro pendiente se compara la contraseña que eligió, para poder pedirle que verifique el mail.
        String hash = usuario == null ? null : !usuario.sinDuenio() ? usuario.password()
                : registrosPendientes.buscar(usuario.id()).map(p -> p.datos().getPassword()).orElse(null);
        if (hash == null || loginRequestDto.getPassword() == null || !passwordEncoder.matches(loginRequestDto.getPassword(), hash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Credenciales incorrectas");
        }

        if (usuario.isCuentaEliminada()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Esta cuenta fue eliminada.");
        }

        if (Boolean.FALSE.equals(usuario.emailVerificado()) && !"ADMIN".equalsIgnoreCase(usuario.rol())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body("Debés verificar tu correo electrónico antes de ingresar. Te enviamos un código al registrarte.");
        }

        iniciarSesion(response, usuario, false);

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @PostMapping("/google")
    public ResponseEntity<?> loginWithGoogle(@RequestBody GoogleLoginDto googleLoginDto, HttpServletResponse response) {
        if (googleLoginDto.getIdToken() == null || googleLoginDto.getIdToken().isBlank()) {
            return ResponseEntity.badRequest().body("Falta el token de Google.");
        }
        GoogleIdToken.Payload payload = googleAuthService.verifyGoogleToken(googleLoginDto.getIdToken());
        if (payload == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Token de Google inválido");
        }

        Usuario usuario = googleAuthService.getOrCreateUsuario(payload);
        registrosPendientes.borrar(usuario.id());
        boolean esMock = googleLoginDto.getIdToken().startsWith("mock-");
        iniciarSesion(response, usuario, esMock);

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @PostMapping("/complete-profile")
    @Transactional
    public ResponseEntity<?> completeProfile(@RequestBody CompleteProfileDto dto, HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        if (dto.getNombre() == null || dto.getNombre().trim().isEmpty()
                || dto.getApellido() == null || dto.getApellido().trim().isEmpty()
                || dto.getSexo() == null || dto.getSexo().trim().isEmpty()
                || dto.getFechaNacimiento() == null
                || dto.getTipoDocumento() == null || dto.getTipoDocumento().trim().isEmpty()
                || dto.getNumeroDocumento() == null
                || dto.getTelefono() == null || dto.getTelefono().trim().isEmpty()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Completá todos los campos obligatorios.");
        }

        String tel = dto.getTelefono().trim();
        if (!tel.isEmpty() && !tel.startsWith("+54")) {
            tel = "+54 " + tel;
        }

        Usuario actualizado = usuario.toBuilder()
                .nombre(dto.getNombre().trim())
                .apellido(dto.getApellido().trim())
                .sexo(dto.getSexo())
                .fechaNacimiento(dto.getFechaNacimiento())
                .tipoDocumento(dto.getTipoDocumento())
                .numeroDocumento(dto.getNumeroDocumento())
                .telefono(tel)
                .obraSocial(dto.getObraSocial())
                .numAfiliado(dto.getNumAfiliado())
                .perfilCompleto(true)
                .build();
        DatosPersonales.validar(actualizado, null);
        actualizado = usuarios.actualizar(actualizado);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_USUARIO_ACTUALIZADO_V1,
                "usuario",
                String.valueOf(usuario.id()),
                actualizado.aggregateVersion(),
                new com.tranqui.eventos.data.UsuarioActualizadoData(
                        usuario.id(),
                        usuario.email(),
                        actualizado.nombre(),
                        actualizado.apellido(),
                        actualizado.telefono(),
                        actualizado.rol(),
                        actualizado.isNotificacionesEmailHabilitadas(),
                        consentimientos.aceptado(usuario.id())
                )
        );

        return ResponseEntity.ok(toUserResponseDto(actualizado));
    }

    @GetMapping("/me")
    public ResponseEntity<?> getMe(HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @PostMapping("/aceptar-terminos")
    public ResponseEntity<?> aceptarTerminos(HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        Usuario actualizado = usuario.toBuilder()
                .terminosAceptadosEn(LocalDateTime.now())
                .build();
        usuarios.actualizar(actualizado);
        return ResponseEntity.ok(toUserResponseDto(actualizado));
    }

    @GetMapping("/mi-cuenta")
    public ResponseEntity<?> obtenerMiCuenta(HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.obtenerMiCuenta(usuario.email()));
    }

    @PutMapping("/mi-cuenta")
    public ResponseEntity<?> actualizarMiCuenta(@RequestBody MiCuentaDto dto, HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.actualizarDatosPersonales(usuario.email(), dto));
    }

    @PutMapping("/mi-cuenta/notificaciones")
    public ResponseEntity<?> actualizarPreferenciasNotificacion(
            @RequestBody PreferenciasNotificacionDto dto,
            HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.actualizarPreferenciasNotificacion(usuario.email(), dto.isEmailHabilitado()));
    }

    // Novedades (mail masivo al terminar un mantenimiento): la preferencia vive en usuario.recibir_novedades y, en
    // producción, también en el contacto de Resend (ver NovedadesService). Mismo contrato que el monolito.
    @GetMapping("/mi-cuenta/novedades")
    public ResponseEntity<?> obtenerSuscripcionNovedades(HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(java.util.Map.of("recibir", novedadesService.recibeNovedades(usuario)));
    }

    @PutMapping("/mi-cuenta/novedades")
    public ResponseEntity<?> actualizarSuscripcionNovedades(
            @RequestBody java.util.Map<String, Boolean> body,
            HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        boolean recibir = body != null && Boolean.TRUE.equals(body.get("recibir"));
        novedadesService.cambiarSuscripcion(usuario, recibir);
        return ResponseEntity.ok(java.util.Map.of("recibir", recibir));
    }

    /** El permiso para usar turnos y pagos en estadísticas. No condiciona nada. */
    @GetMapping("/mi-cuenta/analisis")
    public ResponseEntity<?> obtenerPermisoAnalisis(HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(new PermisoAnalisisDto(accountService.permisoAnalisis(usuario.id())));
    }

    @PutMapping("/mi-cuenta/analisis")
    public ResponseEntity<?> decidirPermisoAnalisis(@RequestBody PermisoAnalisisDto dto, HttpServletRequest request) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        if (dto.acepta() == null) {
            return ResponseEntity.badRequest().body("Falta indicar si aceptás o no.");
        }
        accountService.decidirPermisoAnalisis(usuario.email(), dto.acepta());
        return ResponseEntity.ok(dto);
    }

    @PostMapping("/mi-cuenta/password")
    public ResponseEntity<?> cambiarPassword(@RequestBody CambiarPasswordDto dto, HttpServletRequest request,
                                             HttpServletResponse response) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            accountService.cambiarPassword(usuario.email(), dto.getCurrentPassword(), dto.getNewPassword());
            iniciarSesion(response, usuario, false);
            return ResponseEntity.ok("Contraseña actualizada correctamente.");
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
        }
    }

    @PostMapping("/set-new-password")
    public ResponseEntity<?> setNewPassword(@RequestBody SetNewPasswordDto dto, HttpServletRequest request,
                                            HttpServletResponse response) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String rawPass = dto.getNewPassword();
        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La nueva contraseña debe tener al menos 8 caracteres, incluir una letra mayúscula, una minúscula y un número.");
        }

        Usuario actualizado = usuario.toBuilder()
                .password(passwordEncoder.encode(rawPass))
                .mustChangePassword(false)
                .build();
        usuarios.actualizar(actualizado);
        iniciarSesion(response, actualizado, false);

        return ResponseEntity.ok(toUserResponseDto(actualizado));
    }

    @PostMapping("/mi-cuenta/eliminar")
    public ResponseEntity<?> eliminarCuenta(
            @RequestBody(required = false) EliminarCuentaDto dto,
            HttpServletRequest request,
            HttpServletResponse response) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            accountService.eliminarCuenta(usuario.email(), dto != null ? dto.getPassword() : null);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
        }

        agregarCookieSesion(response, "", 0, false);
        return ResponseEntity.ok("Cuenta eliminada.");
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest request, HttpServletResponse response) {
        Usuario usuario = usuarioAutenticado(request);
        if (usuario != null) {
            usuarios.cerrarSesion(usuario.id());
        }
        agregarCookieSesion(response, "", 0, false);
        return ResponseEntity.ok("Sesión cerrada");
    }
}
