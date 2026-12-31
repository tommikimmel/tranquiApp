package com.tranqui.app.controller;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.tranqui.app.model.RegistroPendiente;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.dto.GoogleLoginDto;
import com.tranqui.app.model.dto.UserResponseDto;
import com.tranqui.app.service.DatosPersonales;
import com.tranqui.app.service.GoogleAuthService;
import com.tranqui.app.service.JwtService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.transaction.annotation.Transactional;
import com.tranqui.app.eventos.OutboxPublisher;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.CodigoVerificacionGeneradoData;
import com.tranqui.eventos.data.UsuarioRegistradoData;
import com.tranqui.app.repository.UsuarioRepository;
import jakarta.persistence.EntityNotFoundException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String REGISTRO_VENCIDO = "El registro venció. Volvé a registrarte para recibir un código nuevo.";

    @Autowired
    private OutboxPublisher outboxPublisher;

    @Autowired
    private GoogleAuthService googleAuthService;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private com.tranqui.app.repository.RegistroPendienteRepository registrosPendientes;

    @Autowired
    private com.tranqui.app.repository.PlanRepository planRepository;

    @Autowired
    private com.tranqui.app.repository.SubscriptionRepository subscriptionRepository;

    @org.springframework.beans.factory.annotation.Value("${suscripciones.externo:false}")
    private boolean suscripcionesExterno;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private org.springframework.core.env.Environment env;

    @Autowired
    private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

    @Autowired
    private com.tranqui.app.service.ResendEmailService resendEmailService;

    @Autowired
    private com.tranqui.app.service.AccountService accountService;

    @org.springframework.beans.factory.annotation.Value("${google.client-id:dummy-client-id}")
    private String clientId;

    // Same length caps as MedicoService.trimToNull for the equivalent edit-profile fields —
    // keep the two in sync so a doctor's Torre/Piso/Depto/Barrio survive registration and later
    // edits identically.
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

    @Transactional
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody com.tranqui.app.model.dto.RegisterRequestDto registerRequestDto) {
        String emailClean = registerRequestDto.getEmail() != null ? registerRequestDto.getEmail().trim().toLowerCase() : "";
        String emailRegex = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$";
        if (emailClean.isEmpty() || !emailClean.matches(emailRegex)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El formato del email es inválido.");
        }

        Rol rolRegistro = registerRequestDto.getRol();
        if (rolRegistro != Rol.PACIENTE && rolRegistro != Rol.PSIQUIATRA) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El rol debe ser PACIENTE o PSIQUIATRA.");
        }

        String rawPass = registerRequestDto.getPassword();
        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La contraseña debe tener al menos 8 caracteres, incluir al menos una letra mayúscula, una minúscula y un número.");
        }

        Usuario existente = usuarioRepository.bloquearPorEmail(emailClean).orElse(null);
        if (existente != null && !existente.sinDuenio()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El email ya está registrado");
        }

        if (!Boolean.TRUE.equals(registerRequestDto.getAceptaTerminos())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Debés aceptar los términos y condiciones para registrarte.");
        }

        if (registerRequestDto.getFotoUrl() != null
                && com.tranqui.app.util.ImageUtils.decodedByteSize(registerRequestDto.getFotoUrl()) > 3L * 1024 * 1024) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La foto de perfil es demasiado grande (máx. 3MB). Elegí una imagen más liviana.");
        }

        // Same domicilio length bounds as MedicoService.actualizarPerfil — see that comment for
        // why (Nominatim's raw display_name for an Argentine address used to end up stored here).
        String domicilioAtencionTrim = registerRequestDto.getDomicilioAtencion() != null
                ? registerRequestDto.getDomicilioAtencion().trim() : null;
        if (domicilioAtencionTrim != null && !domicilioAtencionTrim.isEmpty()
                && (domicilioAtencionTrim.length() < 8 || domicilioAtencionTrim.length() > 140)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(
                    "El domicilio de atención debe tener entre 8 y 140 caracteres. Usá el buscador de direcciones y elegí una sugerencia en vez de pegar la dirección completa.");
        }

        // Torre/Piso/Depto/Barrio solo tienen sentido si el médico atiende de forma presencial —
        // misma regla que MedicoService.actualizarPerfil para el flujo de edición de perfil.
        boolean presencial = Boolean.TRUE.equals(registerRequestDto.getOfrecePresencial());
        registerRequestDto.setDomicilioAtencion(domicilioAtencionTrim);
        registerRequestDto.setDomicilioAtencionTorre(presencial ? trimToNull(registerRequestDto.getDomicilioAtencionTorre(), 50) : null);
        registerRequestDto.setDomicilioAtencionPiso(presencial ? trimToNull(registerRequestDto.getDomicilioAtencionPiso(), 20) : null);
        registerRequestDto.setDomicilioAtencionDepto(presencial ? trimToNull(registerRequestDto.getDomicilioAtencionDepto(), 20) : null);
        registerRequestDto.setDomicilioAtencionBarrio(presencial ? trimToNull(registerRequestDto.getDomicilioAtencionBarrio(), 100) : null);
        registerRequestDto.setEmail(emailClean);
        registerRequestDto.setPassword(passwordEncoder.encode(rawPass));

        Usuario usuario = Usuario.builder().email(emailClean).build();
        completar(usuario, registerRequestDto);
        DatosPersonales.validar(usuario, null);
        DatosPersonales.validarLargos(usuario);

        String codigoVerificacion = String.format("%06d", new java.util.Random().nextInt(1000000));
        java.time.LocalDateTime expiresAt = java.time.LocalDateTime.now().plusMinutes(15);

        if (existente != null) {
            // La cuenta de la reserva no se toca hasta que se verifique el mail (ver verifyEmail).
            RegistroPendiente enCurso = registrosPendientes.findById(existente.getId()).filter(p -> !p.vencido()).orElse(null);
            if (enCurso != null && !passwordEncoder.matches(rawPass, enCurso.getDatos().getPassword())) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(
                        "Ya hay un registro en curso con ese mail. Revisá tu correo o, si no fuiste vos, volvé a probar en 15 minutos.");
            }
            RegistroPendiente pendiente = new RegistroPendiente(existente.getId(), registerRequestDto,
                    enCurso != null ? enCurso.getCreadoEn() : java.time.LocalDateTime.now());
            registrosPendientes.save(pendiente);
            existente.setCodigoVerificacion(codigoVerificacion);
            existente.setCodigoVerificacionExpiresAt(pendiente.venceEn());
            usuario = usuarioRepository.saveAndFlush(existente);
        } else {
            usuario.setEmailVerificado(false);
            usuario.setCodigoVerificacion(codigoVerificacion);
            usuario.setCodigoVerificacionExpiresAt(expiresAt);
            usuario.setTerminosAceptadosEn(java.time.LocalDateTime.now());
            try {
                usuario = usuarioRepository.save(usuario);
            } catch (org.springframework.dao.DataIntegrityViolationException e) {
                // Defense in depth against the race where two concurrent /register requests for the
                // same email both pass the check above before either commits: the DB's
                // UNIQUE constraint on usuario.email still rejects the second INSERT, so surface the
                // same "already registered" message instead of letting it bubble up as a 500. It has to be
                // thrown: the transaction is already rollback-only and a normal return would fail on commit.
                throw new IllegalArgumentException("El email ya está registrado");
            }
            altaRegistrada(usuario);
        }

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        codigoVerificacion,
                        "REGISTRO",
                        registerRequestDto.getNombre()
                )
        );

        resendEmailService.enviarCodigoVerificacion(usuario.getEmail(), registerRequestDto.getNombre(), codigoVerificacion);

        java.util.Map<String, Object> response = new java.util.HashMap<>();
        response.put("message", "Registro exitoso. Se envió un código de verificación a tu correo.");
        response.put("email", emailClean);
        response.put("requiresVerification", true);
        return ResponseEntity.ok(response);
    }

    /** Los datos del registro sobre {@code u}: los personales que el registro no trae quedan como estaban. */
    private static void completar(Usuario u, com.tranqui.app.model.dto.RegisterRequestDto dto) {
        String tel = dto.getTelefono();
        if (tel != null && !tel.trim().isEmpty() && !tel.trim().startsWith("+54")) {
            tel = "+54 " + tel.trim();
        }
        u.setPassword(dto.getPassword());
        u.setRol(dto.getRol());
        u.setNombre(dto.getNombre());
        u.setApellido(dto.getApellido());
        u.setSexo(o(dto.getSexo(), u.getSexo()));
        u.setFechaNacimiento(o(dto.getFechaNacimiento(), u.getFechaNacimiento()));
        u.setTipoDocumento(o(dto.getTipoDocumento(), u.getTipoDocumento()));
        u.setNumeroDocumento(o(dto.getNumeroDocumento(), u.getNumeroDocumento()));
        u.setCuil(o(dto.getCuil(), u.getCuil()));
        u.setTelefono(o(tel, u.getTelefono()));
        u.setObraSocial(o(dto.getObraSocial(), u.getObraSocial()));
        u.setNumAfiliado(o(dto.getNumAfiliado(), u.getNumAfiliado()));
        u.setFotoUrl(o(dto.getFotoUrl(), u.getFotoUrl()));
        u.setMatricula(dto.getMatricula());
        u.setTitulo(dto.getTitulo());
        u.setSpecialty(dto.getSpecialty());
        u.setCuit(dto.getCuit());
        u.setDomicilioAtencion(dto.getDomicilioAtencion());
        u.setDomicilioLat(dto.getDomicilioLat());
        u.setDomicilioLng(dto.getDomicilioLng());
        u.setDomicilioAtencionTorre(dto.getDomicilioAtencionTorre());
        u.setDomicilioAtencionPiso(dto.getDomicilioAtencionPiso());
        u.setDomicilioAtencionDepto(dto.getDomicilioAtencionDepto());
        u.setDomicilioAtencionBarrio(dto.getDomicilioAtencionBarrio());
        u.setMatriculaTipo(dto.getMatriculaTipo());
        u.setMatriculaProvincia(dto.getMatriculaProvincia());
        u.setMatriculaNumero(dto.getMatriculaNumero());
        u.setOfreceOnline(dto.getOfreceOnline());
        u.setOfrecePresencial(dto.getOfrecePresencial());
        u.setProfession(o(dto.getProfession(), dto.getRol() == Rol.PSIQUIATRA ? "psiquiatra" : null));
        u.setLicenseType(o(dto.getLicenseType(), dto.getMatriculaTipo()));
        u.setLicenseNumber(o(dto.getLicenseNumber(), o(dto.getMatricula(),
                dto.getMatriculaNumero() != null ? String.valueOf(dto.getMatriculaNumero()) : null)));
        u.setLicenseJurisdiction(o(dto.getLicenseJurisdiction(), dto.getMatriculaProvincia()));
        u.setLicenseDocumentUrl(dto.getLicenseDocumentUrl());
        u.setTaxIdType(o(dto.getTaxIdType(), "CUIT"));
        u.setTaxId(o(dto.getTaxId(), dto.getCuit()));
        u.setLegalName(o(dto.getLegalName(), (dto.getNombre() + " " + o(dto.getApellido(), "")).trim()));
        u.setIvaConditionId(o(dto.getIvaConditionId(), 6));
        u.setFiscalAddress(o(dto.getFiscalAddress(), dto.getDomicilioAtencion()));
        u.setVerificadoAdmin(dto.getRol() == Rol.PACIENTE && dto.getProfession() == null ? true : null);
    }

    private static <T> T o(T nuevo, T actual) {
        return nuevo != null ? nuevo : actual;
    }

    /** Crea la suscripción inicial del profesional y avisa el alta a los demás servicios. */
    private void altaRegistrada(Usuario usuario) {
        // Si es un profesional de la salud, inicializar registro de suscripción (§6)
        if (!suscripcionesExterno && (usuario.getRol() == Rol.PSIQUIATRA || usuario.getProfession() != null)) {
            String planCode = "psiquiatra".equalsIgnoreCase(usuario.getProfession()) ? "clinico" : "consultorio";
            com.tranqui.app.model.Plan plan = planRepository.findByCode(planCode).orElse(null);
            if (plan != null) {
                com.tranqui.app.model.Subscription initialSub = com.tranqui.app.model.Subscription.builder()
                        .professional(usuario)
                        .plan(plan)
                        .status(com.tranqui.app.model.SubscriptionStatus.PENDING_VERIFICATION)
                        .seats(1)
                        .billingSource(com.tranqui.app.model.BillingSource.MANUAL_TRANSFER)
                        .amountArs(plan.getPriceArs())
                        .createdAt(java.time.LocalDateTime.now())
                        .updatedAt(java.time.LocalDateTime.now())
                        .build();
                subscriptionRepository.save(initialSub);
            }
        }

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new UsuarioRegistradoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        usuario.getNombre(),
                        usuario.getApellido(),
                        usuario.getRol() != null ? usuario.getRol().name() : null
                )
        );
    }

    @Transactional
    @PostMapping("/verify-email")
    public ResponseEntity<?> verifyEmail(@RequestBody com.tranqui.app.model.dto.VerifyEmailDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarioRepository.bloquearPorEmail(cleanEmail)
                .orElse(null);

        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Usuario no encontrado.");
        }

        if (Boolean.TRUE.equals(usuario.getEmailVerificado())) {
            return ResponseEntity.ok("Tu email ya está verificado.");
        }

        if (usuario.getCodigoVerificacion() == null || !usuario.getCodigoVerificacion().equals(dto.getCodigo() != null ? dto.getCodigo().trim() : "")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de verificación incorrecto.");
        }

        if (usuario.getCodigoVerificacionExpiresAt() != null && java.time.LocalDateTime.now().isAfter(usuario.getCodigoVerificacionExpiresAt())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El código ha expirado. Solicitá uno nuevo.");
        }

        // Si mientras tanto la cuenta consiguió contraseña (recuperación por mail), el registro pendiente ya no vale.
        RegistroPendiente pendiente = pendienteDe(usuario);
        if (pendiente != null && pendiente.vencido()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(REGISTRO_VENCIDO);
        }
        if (pendiente != null) {
            completar(usuario, pendiente.getDatos());
            usuario.setTerminosAceptadosEn(pendiente.getCreadoEn());
        }
        usuario.setEmailVerificado(true);
        usuario.setCodigoVerificacion(null);
        usuario.setCodigoVerificacionExpiresAt(null);
        usuarioRepository.saveAndFlush(usuario);
        registrosPendientes.deleteById(usuario.getId());
        if (pendiente != null) {
            altaRegistrada(usuario);
        }

        return ResponseEntity.ok("Email verificado correctamente. Ya podés iniciar sesión.");
    }

    @Transactional
    @PostMapping("/resend-code")
    public ResponseEntity<?> resendCode(@RequestBody com.tranqui.app.model.dto.VerifyEmailDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarioRepository.bloquearPorEmail(cleanEmail)
                .orElse(null);

        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Usuario no encontrado.");
        }

        if (Boolean.TRUE.equals(usuario.getEmailVerificado())) {
            return ResponseEntity.ok("Tu email ya está verificado.");
        }

        RegistroPendiente pendiente = pendienteDe(usuario);
        if (pendiente != null && pendiente.vencido()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(REGISTRO_VENCIDO);
        }

        String nuevoCodigo = String.format("%06d", new java.util.Random().nextInt(1000000));
        usuario.setCodigoVerificacion(nuevoCodigo);
        usuario.setCodigoVerificacionExpiresAt(pendiente != null ? pendiente.venceEn() : java.time.LocalDateTime.now().plusMinutes(15));
        usuarioRepository.saveAndFlush(usuario);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        nuevoCodigo,
                        "EMAIL_VERIFICATION",
                        usuario.getNombre()
                )
        );

        resendEmailService.enviarCodigoVerificacion(usuario.getEmail(), usuario.getNombre(), nuevoCodigo);
        return ResponseEntity.ok("Código reenviado a tu correo.");
    }

    @Transactional
    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody com.tranqui.app.model.dto.ForgotPasswordDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarioRepository.findByEmail(cleanEmail).orElse(null);

        // Retornar mensaje estándar aun si no existe para evitar enumeración de emails
        if (usuario == null) {
            return ResponseEntity.ok("Si el correo está registrado, recibirás las instrucciones en tu bandeja de entrada.");
        }

        String resetCode = String.format("%06d", new java.util.Random().nextInt(1000000));
        usuario.setResetPasswordCode(resetCode);
        usuario.setResetPasswordExpiresAt(java.time.LocalDateTime.now().plusMinutes(15));
        usuarioRepository.saveAndFlush(usuario);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new CodigoVerificacionGeneradoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        resetCode,
                        "PASSWORD_RESET",
                        usuario.getNombre()
                )
        );

        resendEmailService.enviarCodigoRecuperacion(usuario.getEmail(), usuario.getNombre(), resetCode);
        return ResponseEntity.ok("Si el correo está registrado, recibirás las instrucciones en tu bandeja de entrada.");
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody com.tranqui.app.model.dto.ResetPasswordDto dto) {
        String cleanEmail = dto.getEmail() != null ? dto.getEmail().trim().toLowerCase() : "";
        String rawPass = dto.getNewPassword();

        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La nueva contraseña debe tener al menos 8 caracteres, incluir una letra mayúscula, una minúscula y un número.");
        }

        Usuario usuario = usuarioRepository.findByEmail(cleanEmail).orElse(null);
        if (usuario == null) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de recuperación inválido o expirado.");
        }

        if (usuario.getResetPasswordCode() == null || !usuario.getResetPasswordCode().equals(dto.getCodigo() != null ? dto.getCodigo().trim() : "")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Código de recuperación incorrecto.");
        }

        if (usuario.getResetPasswordExpiresAt() != null && java.time.LocalDateTime.now().isAfter(usuario.getResetPasswordExpiresAt())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("El código de recuperación ha expirado. Solicitá uno nuevo.");
        }

        usuario.setPassword(passwordEncoder.encode(rawPass));
        usuario.setResetPasswordCode(null);
        usuario.setResetPasswordExpiresAt(null);
        usuarioRepository.save(usuario);

        return ResponseEntity.ok("Tu contraseña ha sido restablecida con éxito. Ya podés iniciar sesión.");
    }

    private RegistroPendiente pendienteDe(Usuario usuario) {
        return usuario.sinDuenio() ? registrosPendientes.findById(usuario.getId()).orElse(null) : null;
    }

    private UserResponseDto toUserResponseDto(Usuario u) {
        UserResponseDto dto = new UserResponseDto(
                u.getId(),
                u.getNombre(),
                u.getEmail(),
                u.getRol(),
                u.getTelefono(),
                u.isPerfilCompleto(),
                u.getTerminosAceptadosEn() == null,
                u.isMustChangePassword()
        );
        dto.setProfession(u.getProfession());
        dto.setCanPrescribe(u.isCanPrescribe());
        dto.setVerificadoAdmin(u.getVerificadoAdmin());
        dto.setLicenseVerifiedAt(u.getLicenseVerifiedAt());
        return dto;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody com.tranqui.app.model.dto.LoginRequestDto loginRequestDto, HttpServletResponse response) {
        String cleanEmail = loginRequestDto.getEmail() != null ? loginRequestDto.getEmail().trim().toLowerCase() : "";
        Usuario usuario = usuarioRepository.findByEmail(cleanEmail)
                .orElse(null);

        // Con el registro pendiente se compara la contraseña que eligió, para poder pedirle que verifique el mail.
        RegistroPendiente pendiente = usuario != null ? pendienteDe(usuario) : null;
        String hash = pendiente != null ? pendiente.getDatos().getPassword() : usuario != null ? usuario.getPassword() : null;
        if (hash == null || loginRequestDto.getPassword() == null || !passwordEncoder.matches(loginRequestDto.getPassword(), hash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Credenciales incorrectas");
        }

        if (usuario.isCuentaEliminada()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Esta cuenta fue eliminada.");
        }

        if (Boolean.FALSE.equals(usuario.getEmailVerificado()) && usuario.getRol() != Rol.ADMIN) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body("Debés verificar tu correo electrónico antes de ingresar. Te enviamos un código al registrarte.");
        }

        String jwtToken = jwtService.generateToken(usuario);

        boolean secureCookie = true;
        String sameSiteVal = "Strict";
        boolean isDev = java.util.Arrays.asList(env.getActiveProfiles()).contains("dev");
        if (isDev || "dummy-client-id".equals(clientId)) {
            secureCookie = false;
            sameSiteVal = "Lax";
        }

        ResponseCookie cookie = ResponseCookie.from("SESSION-TOKEN", jwtToken)
                .httpOnly(true)
                .secure(secureCookie)
                .path("/")
                .maxAge(7 * 24 * 60 * 60) // 7 days
                .sameSite(sameSiteVal)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @PostMapping("/google")
    public ResponseEntity<?> loginWithGoogle(@RequestBody GoogleLoginDto googleLoginDto, HttpServletResponse response) {
        GoogleIdToken.Payload payload = googleAuthService.verifyGoogleToken(googleLoginDto.getIdToken());
        if (payload == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Token de Google inválido");
        }

        Usuario usuario = googleAuthService.getOrCreateUsuario(payload);
        registrosPendientes.deleteById(usuario.getId());
        String jwtToken = jwtService.generateToken(usuario);

        boolean secureCookie = true;
        String sameSiteVal = "Strict";

        // Check if dev profile is active
        boolean isDev = java.util.Arrays.asList(env.getActiveProfiles()).contains("dev");

        // Disable secure cookie and set SameSite to Lax in development/simulation mode
        if (isDev || "dummy-client-id".equals(clientId) || (googleLoginDto.getIdToken() != null && googleLoginDto.getIdToken().startsWith("mock-"))) {
            secureCookie = false;
            sameSiteVal = "Lax";
        }

        // Configurar cookie de sesión HttpOnly
        ResponseCookie cookie = ResponseCookie.from("SESSION-TOKEN", jwtToken)
                .httpOnly(true)
                .secure(secureCookie)
                .path("/")
                .maxAge(7 * 24 * 60 * 60) // 7 days
                .sameSite(sameSiteVal)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    // Fills in the Paso 2 profile data (nombre, apellido, sexo, fechaNacimiento,
    // tipoDocumento, numeroDocumento, telefono) that Google sign-in never collects. Called
    // from the "complete your profile" prompt shown on the main screen while
    // usuario.perfilCompleto is false — see GoogleAuthService.getOrCreateUsuario.
    @PostMapping("/complete-profile")
    @Transactional
    public ResponseEntity<?> completeProfile(
            @RequestBody com.tranqui.app.model.dto.CompleteProfileDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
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

        Usuario usuario = usuarioRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new EntityNotFoundException("Usuario no encontrado"));

        String tel = dto.getTelefono().trim();
        if (!tel.isEmpty() && !tel.startsWith("+54")) {
            tel = "+54 " + tel;
        }

        usuario.setNombre(dto.getNombre().trim());
        usuario.setApellido(dto.getApellido().trim());
        usuario.setSexo(dto.getSexo());
        usuario.setFechaNacimiento(dto.getFechaNacimiento());
        usuario.setTipoDocumento(dto.getTipoDocumento());
        usuario.setNumeroDocumento(dto.getNumeroDocumento());
        usuario.setTelefono(tel);
        usuario.setObraSocial(dto.getObraSocial());
        usuario.setNumAfiliado(dto.getNumAfiliado());
        usuario.setPerfilCompleto(true);
        DatosPersonales.validar(usuario, null);
        DatosPersonales.validarLargos(usuario);
        usuarioRepository.saveAndFlush(usuario);
        // Notificaciones (contactos) y, desde la Fase 5, el servicio de profesionales copian estos datos.
        outboxPublisher.publicar(
                Topicos.IDENTIDAD_USUARIO_ACTUALIZADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new com.tranqui.eventos.data.UsuarioActualizadoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        usuario.getNombre(),
                        usuario.getApellido(),
                        usuario.getTelefono(),
                        usuario.getRol() != null ? usuario.getRol().name() : null,
                        usuario.isNotificacionesEmailHabilitadas()
                )
        );

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @GetMapping("/me")
    public ResponseEntity<?> getMe(@AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        Usuario usuario = usuarioRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new EntityNotFoundException("Usuario no encontrado"));
        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    // Cuentas creadas por Google sign-in (getOrCreateUsuario) nunca piden aceptar los términos
    // en el momento de la creación — quedan con terminosAceptadosEn == null hasta que llaman a
    // este endpoint, gatillado por el modal de aceptación que el frontend muestra mientras
    // currentUser.requiereAceptarTerminos sea true (ver App.tsx).
    @PostMapping("/aceptar-terminos")
    public ResponseEntity<?> aceptarTerminos(@AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        Usuario usuario = usuarioRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new EntityNotFoundException("Usuario no encontrado"));
        usuario.setTerminosAceptadosEn(java.time.LocalDateTime.now());
        usuarioRepository.save(usuario);
        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    // ── Mi Cuenta ────────────────────────────────────────────────────────────
    @GetMapping("/mi-cuenta")
    public ResponseEntity<?> obtenerMiCuenta(@AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.obtenerMiCuenta(userDetails.getUsername()));
    }

    @PutMapping("/mi-cuenta")
    public ResponseEntity<?> actualizarMiCuenta(
            @RequestBody com.tranqui.app.model.dto.MiCuentaDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.actualizarDatosPersonales(userDetails.getUsername(), dto));
    }

    @PutMapping("/mi-cuenta/notificaciones")
    public ResponseEntity<?> actualizarPreferenciasNotificacion(
            @RequestBody com.tranqui.app.model.dto.PreferenciasNotificacionDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(accountService.actualizarPreferenciasNotificacion(
                userDetails.getUsername(), dto.isEmailHabilitado()));
    }

    // Suscripción a las novedades (mail masivo al terminar un mantenimiento). Sirve para pacientes
    // y profesionales. Ver NovedadesService.
    @GetMapping("/mi-cuenta/novedades")
    public ResponseEntity<?> obtenerSuscripcionNovedades(@AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(java.util.Map.of("recibir", accountService.recibeNovedades(userDetails.getUsername())));
    }

    @PutMapping("/mi-cuenta/novedades")
    public ResponseEntity<?> actualizarSuscripcionNovedades(
            @RequestBody java.util.Map<String, Boolean> body,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        boolean recibir = Boolean.TRUE.equals(body.get("recibir"));
        accountService.cambiarSuscripcionNovedades(userDetails.getUsername(), recibir);
        return ResponseEntity.ok(java.util.Map.of("recibir", recibir));
    }

    @PostMapping("/mi-cuenta/password")
    public ResponseEntity<?> cambiarPassword(
            @RequestBody com.tranqui.app.model.dto.CambiarPasswordDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            accountService.cambiarPassword(userDetails.getUsername(), dto.getCurrentPassword(), dto.getNewPassword());
            return ResponseEntity.ok("Contraseña actualizada correctamente.");
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
        }
    }

    // Forced first-login change after an admin reset the password (Usuario.mustChangePassword —
    // see AdminController#resetPassword). Deliberately doesn't ask for the current/temporary
    // password like /mi-cuenta/password does: the person already had to log in with it to reach
    // this endpoint at all, and re-typing a password they just got emailed and pasted in adds
    // friction without any real security benefit.
    @PostMapping("/set-new-password")
    public ResponseEntity<?> setNewPassword(
            @RequestBody com.tranqui.app.model.dto.SetNewPasswordDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String rawPass = dto.getNewPassword();
        if (rawPass == null || rawPass.length() < 8 || !rawPass.matches(".*[A-Z].*") || !rawPass.matches(".*[a-z].*") || !rawPass.matches(".*[0-9].*")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("La nueva contraseña debe tener al menos 8 caracteres, incluir una letra mayúscula, una minúscula y un número.");
        }

        Usuario usuario = usuarioRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new EntityNotFoundException("Usuario no encontrado"));
        usuario.setPassword(passwordEncoder.encode(rawPass));
        usuario.setMustChangePassword(false);
        usuarioRepository.save(usuario);

        return ResponseEntity.ok(toUserResponseDto(usuario));
    }

    @PostMapping("/mi-cuenta/eliminar")
    public ResponseEntity<?> eliminarCuenta(
            @RequestBody(required = false) com.tranqui.app.model.dto.EliminarCuentaDto dto,
            @AuthenticationPrincipal UserDetails userDetails,
            HttpServletResponse response) {
        if (userDetails == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            accountService.eliminarCuenta(userDetails.getUsername(), dto != null ? dto.getPassword() : null);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
        }

        // Same cookie-clearing mechanism as /logout — the account is gone, so the session
        // shouldn't keep authenticating as it.
        boolean secureCookie = true;
        String sameSiteVal = "Strict";
        boolean isDev = java.util.Arrays.asList(env.getActiveProfiles()).contains("dev");
        if (isDev || "dummy-client-id".equals(clientId)) {
            secureCookie = false;
            sameSiteVal = "Lax";
        }
        ResponseCookie cookie = ResponseCookie.from("SESSION-TOKEN", "")
                .httpOnly(true)
                .secure(secureCookie)
                .path("/")
                .maxAge(0)
                .sameSite(sameSiteVal)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        return ResponseEntity.ok("Cuenta eliminada.");
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletResponse response) {
        boolean secureCookie = true;
        String sameSiteVal = "Strict";

        boolean isDev = java.util.Arrays.asList(env.getActiveProfiles()).contains("dev");
        if (isDev || "dummy-client-id".equals(clientId)) {
            secureCookie = false;
            sameSiteVal = "Lax";
        }

        ResponseCookie cookie = ResponseCookie.from("SESSION-TOKEN", "")
                .httpOnly(true)
                .secure(secureCookie)
                .path("/")
                .maxAge(0)
                .sameSite(sameSiteVal)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return ResponseEntity.ok("Sesión cerrada");
    }
}
