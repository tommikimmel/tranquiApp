package com.tranqui.app.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.repository.UsuarioRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.tranqui.app.eventos.OutboxPublisher;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.UsuarioRegistradoData;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.Collections;

@Service
public class GoogleAuthService {

    @Autowired
    private OutboxPublisher outboxPublisher;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Value("${google.client-id:dummy-client-id}")
    private String clientId;

    @Value("${google.simulado:false}")
    private boolean googleSimulado;

    private GoogleIdTokenVerifier verifier;

    private GoogleIdTokenVerifier getVerifier() {
        if (this.verifier == null) {
            this.verifier = new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), new GsonFactory())
                    .setAudience(Collections.singletonList(clientId))
                    .build();
        }
        return this.verifier;
    }

    public GoogleIdToken.Payload verifyGoogleToken(String tokenString) {
        if (googleSimulado && ("mock-token".equals(tokenString) || (tokenString != null && tokenString.startsWith("mock-")))) {
            GoogleIdToken.Payload mockPayload = new GoogleIdToken.Payload();
            String email = "paula@tranqui.com";
            String name = "Lic. María Paula Rossi";
            if (tokenString.startsWith("mock-") && tokenString.contains("@")) {
                email = tokenString.substring(5);
                java.util.Optional<Usuario> existing = usuarioRepository.findByEmail(email);
                if (existing.isPresent()) {
                    name = existing.get().getNombre();
                } else {
                    name = email.split("@")[0];
                }
            }
            mockPayload.setEmail(email);
            mockPayload.set("name", name);
            return mockPayload;
        }
        try {
            GoogleIdToken idToken = getVerifier().verify(tokenString);
            if (idToken != null) {
                return idToken.getPayload();
            }
        } catch (GeneralSecurityException | IOException | IllegalArgumentException e) {
            // A malformed/garbage token string throws IllegalArgumentException before it even
            // reaches signature verification; treat it the same as any other invalid token.
        }
        return null;
    }

    @Transactional
    public Usuario getOrCreateUsuario(GoogleIdToken.Payload payload) {
        // Must match the trim().toLowerCase() normalization AuthController.register/login use,
        // otherwise a Google sign-in for "John@Gmail.com" and a password registration for
        // "john@gmail.com" are treated as different users by findByEmail's exact-match lookup —
        // letting someone register a password account for an email that already has a Google
        // account (or vice versa), which is exactly the duplicate-email bug this closes.
        String email = payload.getEmail() != null ? payload.getEmail().trim().toLowerCase() : null;
        return usuarioRepository.bloquearPorEmail(email)
                .map(u -> {
                    if (u.sinDuenio()) {
                        // Google probó que el mail es suyo: la cuenta que había creado una reserva ya tiene dueño.
                        u.setEmailVerificado(true);
                        usuarioRepository.save(u);
                    }
                    return u;
                })
                .orElseGet(() -> {
                    String name = (String) payload.get("name");
                    if (name == null) {
                        name = email.split("@")[0];
                    }
                    // Default role is PACIENTE.
                    // Registro simple: Google ya da nombre, apellido y email. El resto (documento, nacimiento,
                    // sexo) se pide en la primera reserva, igual que en el registro con email.
                    String nombreGoogle = (String) payload.get("given_name");
                    String apellidoGoogle = (String) payload.get("family_name");
                    boolean separado = nombreGoogle != null && !nombreGoogle.isBlank();
                    Usuario nuevo = Usuario.builder()
                            .nombre(separado ? nombreGoogle.trim() : name)
                            .apellido(separado && apellidoGoogle != null && !apellidoGoogle.isBlank() ? apellidoGoogle.trim() : null)
                            .email(email)
                            .rol(Rol.PACIENTE)
                            .emailVerificado(true)
                            .perfilCompleto(true)
                            .build();
                    nuevo = usuarioRepository.save(nuevo);
                    outboxPublisher.publicar(
                            Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1,
                            "usuario",
                            String.valueOf(nuevo.getId()),
                            nuevo.getAggregateVersion(),
                            new UsuarioRegistradoData(
                                    nuevo.getId(),
                                    nuevo.getEmail(),
                                    nuevo.getNombre(),
                                    nuevo.getApellido(),
                                    nuevo.getRol() != null ? nuevo.getRol().name() : null
                            )
                    );
                    return nuevo;
                });
    }
}
