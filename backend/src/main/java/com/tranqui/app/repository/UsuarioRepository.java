package com.tranqui.app.repository;

import com.tranqui.app.model.Rol;
import com.tranqui.app.model.Usuario;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByEmail(String email);

    /** Como findByEmail, pero toma la fila: otro pedido sobre la misma cuenta espera a esta transacción. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM Usuario u WHERE u.email = :email")
    Optional<Usuario> bloquearPorEmail(@Param("email") String email);

    Optional<Usuario> findByMpUserId(String mpUserId);

    /** Fase 4: cuentas de Mercado Pago vinculadas, para la carga inicial del servicio de pagos. */
    List<Usuario> findByMpAccessTokenEncryptedIsNotNull();
    List<Usuario> findByRol(Rol rol);

    // Fase 5: carga inicial del servicio de profesionales, paginada (la foto va en base64 dentro de la fila).
    List<Usuario> findByRolOrderByIdAsc(Rol rol, Pageable pageable);
    List<Usuario> findByRolAndGoogleCalendarConnectedTrue(Rol rol);
    Optional<Usuario> findByGoogleWatchChannelId(String googleWatchChannelId);
    List<Usuario> findByGoogleWatchActiveTrueAndGoogleWatchExpiresAtBefore(LocalDateTime limite);

    /** Fase 8: suscriptores para la carga inicial del servicio de pagos (solo rol PSIQUIATRA o con suscripción). */
    @Query("SELECT DISTINCT u FROM Usuario u LEFT JOIN Subscription s ON s.professional = u WHERE u.rol = com.tranqui.app.model.Rol.PSIQUIATRA OR s.id IS NOT NULL")
    List<Usuario> findSuscriptores(Pageable pageable);
}
