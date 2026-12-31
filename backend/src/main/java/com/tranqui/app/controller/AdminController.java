package com.tranqui.app.controller;

import com.tranqui.app.model.Rol;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.model.dto.UsuarioAdminDto;
import com.tranqui.eventos.data.PasswordTemporalGeneradaData;
import com.tranqui.app.model.dto.CambiarEstadoTicketDto;
import com.tranqui.app.repository.UsuarioRepository;
import com.tranqui.app.repository.UsuariosAdmin;
import com.tranqui.app.service.ResendEmailService;
import com.tranqui.app.service.TicketService;
import com.tranqui.app.eventos.OutboxPublisher;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.ProfesionalVisibilidadCambiadaData;
import com.tranqui.eventos.data.VerificacionResueltaData;
import com.tranqui.eventos.data.UsuarioActualizadoData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

    private static final int TAMANO_MAXIMO = 100;

    @Autowired
    private OutboxPublisher outboxPublisher;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private UsuariosAdmin usuariosAdmin;

    @Autowired
    private TicketService ticketService;

    @Autowired
    private ResendEmailService resendEmailService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @org.springframework.beans.factory.annotation.Value("${suscripciones.externo:false}")
    private boolean suscripcionesExterno;

    @GetMapping("/users")
    public ResponseEntity<List<UsuarioAdminDto>> getUsers() {
        return ResponseEntity.ok(usuarioRepository.findAll().stream().map(UsuarioAdminDto::desde).toList());
    }

    public record PaginaUsuarios(List<UsuarioAdminDto> contenido, long total, int pagina, int tamano) {}

    @GetMapping("/users/pagina")
    public ResponseEntity<?> getUsersPagina(@RequestParam(defaultValue = "") String buscar,
                                            @RequestParam(defaultValue = "") String rol,
                                            @RequestParam(defaultValue = "") String estado,
                                            @RequestParam(defaultValue = "registro") String orden,
                                            @RequestParam(defaultValue = "asc") String direccion,
                                            @RequestParam(defaultValue = "0") int pagina,
                                            @RequestParam(defaultValue = "20") int tamano) {
        if (!rol.isEmpty() && Arrays.stream(Rol.values()).noneMatch(r -> r.name().equals(rol))) {
            return ResponseEntity.badRequest().body("Rol inválido");
        }
        if (pagina < 0 || tamano < 1 || tamano > TAMANO_MAXIMO) {
            return ResponseEntity.badRequest().body("Página inválida");
        }
        UsuariosAdmin.Pagina encontrada = usuariosAdmin.pagina(buscar, rol, estado, orden, direccion, pagina, tamano);
        return ResponseEntity.ok(new PaginaUsuarios(
                encontrada.contenido().stream().map(UsuarioAdminDto::desde).toList(), encontrada.total(), pagina, tamano));
    }

    @GetMapping("/users/resumen")
    public ResponseEntity<UsuariosAdmin.Resumen> getUsersResumen() {
        return ResponseEntity.ok(usuariosAdmin.resumen());
    }

    @PutMapping("/users/{id}/rol")
    @Transactional
    public ResponseEntity<?> updateRol(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Usuario no encontrado"));

        String rolStr = body.get("rol");
        try {
            Rol rol = Rol.valueOf(rolStr.toUpperCase());
            usuario.setRol(rol);
            if (rol == Rol.PSIQUIATRA) {
                usuario.setVerificadoAdmin(true);
            }
            usuarioRepository.saveAndFlush(usuario);
            publicarContactoActualizado(usuario);
            return ResponseEntity.ok(UsuarioAdminDto.desde(usuario));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body("Rol inválido");
        }
    }

    // El rol decide quién recibe los avisos de administrador en notificaciones (copia de contactos).
    private void publicarContactoActualizado(Usuario usuario) {
        outboxPublisher.publicar(
                Topicos.IDENTIDAD_USUARIO_ACTUALIZADO_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new UsuarioActualizadoData(
                        usuario.getId(),
                        usuario.getEmail(),
                        usuario.getNombre(),
                        usuario.getApellido(),
                        usuario.getTelefono(),
                        usuario.getRol() != null ? usuario.getRol().name() : null,
                        usuario.isNotificacionesEmailHabilitadas()
                )
        );
    }

    @Autowired
    private com.tranqui.app.service.SubscriptionService subscriptionService;

    @Autowired
    private com.tranqui.app.repository.SubscriptionRepository subscriptionRepository;

    // La transacción va acá: la llamada interna al otro método no pasa por el proxy de Spring.
    @Transactional
    @PostMapping("/users/{id}/verify")
    public ResponseEntity<?> verifyProfessional(@PathVariable Long id) {
        return verifyProfessional(id, null);
    }

    public ResponseEntity<?> verifyProfessional(Long id, org.springframework.security.core.Authentication auth) {
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Usuario no encontrado"));

        usuario.setRol(Rol.PSIQUIATRA);
        usuario.setVerificadoAdmin(true);
        usuario.setLicenseVerifiedAt(java.time.LocalDateTime.now());
        usuario.setLicenseVerifiedBy(auth != null ? auth.getName() : "admin");
        usuarioRepository.saveAndFlush(usuario);
        publicarContactoActualizado(usuario);

        outboxPublisher.publicar(
                Topicos.PROFESIONALES_PROFESIONAL_VISIBILIDAD_CAMBIADA_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new ProfesionalVisibilidadCambiadaData(usuario.getId(), true, "Verificado por admin")
        );
        outboxPublisher.publicar(
                Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new VerificacionResueltaData(usuario.getId(), "VERIFICADO")
        );

        // Actualizar estado en la m�quina de estados de suscripci�n (�6)
        if (!suscripcionesExterno && subscriptionRepository != null) {
            subscriptionRepository.findByProfessionalId(usuario.getId()).ifPresent(sub -> {
                if (subscriptionService != null) {
                    subscriptionService.bloquear(sub);
                }
                if (sub.getStatus() == com.tranqui.app.model.SubscriptionStatus.PENDING_VERIFICATION || sub.getStatus() == com.tranqui.app.model.SubscriptionStatus.REGISTERED
                        || sub.getStatus() == com.tranqui.app.model.SubscriptionStatus.REJECTED) {
                    com.tranqui.app.model.SubscriptionStatus oldStatus = sub.getStatus();
                    sub.setStatus(com.tranqui.app.model.SubscriptionStatus.VERIFIED);
                    subscriptionRepository.save(sub);
                    if (subscriptionService != null) {
                        subscriptionService.logEvent(sub.getId(), "PROFESSIONAL_VERIFIED", oldStatus.name(), com.tranqui.app.model.SubscriptionStatus.VERIFIED.name(), "ADMIN", auth != null ? auth.getName() : "admin", "Matr�cula verificada por admin.");
                    }
                }
            });
        }

        return ResponseEntity.ok(UsuarioAdminDto.desde(usuario));
    }

    // La transacción va acá: la llamada interna al otro método no pasa por el proxy de Spring.
    @Transactional
    @PostMapping("/users/{id}/reject")
    public ResponseEntity<?> rejectProfessional(@PathVariable Long id) {
        return rejectProfessional(id, null);
    }

    public ResponseEntity<?> rejectProfessional(Long id, org.springframework.security.core.Authentication auth) {
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Usuario no encontrado"));

        usuario.setVerificadoAdmin(false);
        usuarioRepository.saveAndFlush(usuario);
            outboxPublisher.publicar(
                    Topicos.PROFESIONALES_PROFESIONAL_VISIBILIDAD_CAMBIADA_V1,
                    String.valueOf(usuario.getId()),
                    usuario.getAggregateVersion(),
                    new ProfesionalVisibilidadCambiadaData(usuario.getId(), false, "Verificaci�n rechazada por admin")
            );
            outboxPublisher.publicar(
                    Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1,
                    String.valueOf(usuario.getId()),
                    usuario.getAggregateVersion(),
                    new VerificacionResueltaData(usuario.getId(), "RECHAZADO")
            );

        if (!suscripcionesExterno && subscriptionRepository != null) {
            subscriptionRepository.findByProfessionalId(usuario.getId()).ifPresent(sub -> {
                if (subscriptionService != null) {
                    subscriptionService.bloquear(sub);
                    subscriptionService.cortarDebitos(sub);
                }
                com.tranqui.app.model.SubscriptionStatus oldStatus = sub.getStatus();
                sub.setStatus(com.tranqui.app.model.SubscriptionStatus.REJECTED);
                subscriptionRepository.save(sub);
                if (subscriptionService != null) {
                    subscriptionService.logEvent(sub.getId(), "PROFESSIONAL_REJECTED", oldStatus.name(), com.tranqui.app.model.SubscriptionStatus.REJECTED.name(), "ADMIN", auth != null ? auth.getName() : "admin", "Verificaci�n rechazada.");
                }
            });
        }

        return ResponseEntity.ok(UsuarioAdminDto.desde(usuario));
    }

    // Genera una contraseña temporal segura, la guarda hasheada, marca mustChangePassword para
    // que el frontend fuerce el formulario de cambio en el próximo login (ver
    // AuthController#setNewPassword), y se la manda por mail al usuario. No queda persistida en
    // texto plano en ningún lado � se la devolvemos al admin acá para que la tenga como respaldo
    // (por si el mail tarda o se pierde), pero solo en esta única respuesta.
    @Transactional
    @PostMapping("/users/{id}/reset-password")
    public ResponseEntity<?> resetPassword(@PathVariable Long id) {
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Usuario no encontrado"));

        if (usuario.getEmail() == null || usuario.getEmail().isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Este usuario no tiene un email registrado.");
        }

        String passwordTemporal = generarPasswordTemporal();
        usuario.setPassword(passwordEncoder.encode(passwordTemporal));
        usuario.setMustChangePassword(true);
        usuarioRepository.saveAndFlush(usuario);

        outboxPublisher.publicar(
                Topicos.IDENTIDAD_PASSWORD_TEMPORAL_GENERADA_V1,
                String.valueOf(usuario.getId()),
                usuario.getAggregateVersion(),
                new PasswordTemporalGeneradaData(
                        usuario.getId(),
                        usuario.getEmail(),
                        usuario.getNombre(),
                        passwordTemporal
                )
        );

        resendEmailService.enviarPasswordTemporal(usuario.getEmail(), usuario.getNombre(), passwordTemporal);

        return ResponseEntity.ok(Map.of("password", passwordTemporal, "email", usuario.getEmail()));
    }

    private String generarPasswordTemporal() {
        // Sin caracteres ambiguos (0/O, 1/l/I) para que copiarla a mano desde el mail o la
        // pantalla no genere errores de tipeo.
        String upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        String lower = "abcdefghjkmnpqrstuvwxyz";
        String digits = "23456789";
        String todos = upper + lower + digits;
        SecureRandom random = new SecureRandom();

        List<Character> chars = new ArrayList<>();
        chars.add(upper.charAt(random.nextInt(upper.length())));
        chars.add(lower.charAt(random.nextInt(lower.length())));
        chars.add(digits.charAt(random.nextInt(digits.length())));
        for (int i = 0; i < 7; i++) {
            chars.add(todos.charAt(random.nextInt(todos.length())));
        }
        Collections.shuffle(chars, random);

        StringBuilder sb = new StringBuilder();
        for (char c : chars) sb.append(c);
        return sb.toString();
    }

    // ���� Tickets de soporte ����������������������������������������������������������������������������������������������������
    // El detalle de un ticket puntual y la respuesta del admin se manejan en TicketController
    // (mismo hilo que ve el paciente/profesional) � acá solo lo que es exclusivamente del admin:
    // ver todos los tickets de todos los usuarios, y cambiar su estado.
    @GetMapping("/tickets")
    public ResponseEntity<?> listarTickets() {
        return ResponseEntity.ok(ticketService.listarTodos());
    }

    @PutMapping("/tickets/{id}/estado")
    public ResponseEntity<?> cambiarEstadoTicket(@PathVariable Long id, @RequestBody CambiarEstadoTicketDto dto) {
        try {
            ticketService.cambiarEstado(id, dto.getEstado());
            return ResponseEntity.ok().build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
        }
    }
}
