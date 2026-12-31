package com.tranqui.app.model;

import com.tranqui.app.model.dto.RegisterRequestDto;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;

/**
 * Un registro hecho sobre una cuenta creada por una reserva ({@link Usuario#sinDuenio()}). Hasta que se verifica el
 * mail no se toca la cuenta: quien se registra todavía no demostró que es suya. Uno por cuenta: mientras está vigente,
 * otro con otra contraseña no lo reemplaza.
 */
@Entity
@Table(name = "registro_pendiente")
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class RegistroPendiente {

    @Id
    @Column(name = "usuario_id")
    private Long usuarioId;

    /** El pedido de registro, con la contraseña ya cifrada. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "datos", nullable = false)
    private RegisterRequestDto datos;

    @Column(name = "creado_en", nullable = false)
    private LocalDateTime creadoEn;

    /** Desde el primer registro, no desde el último código: si no, reenviarlo bloquearía el mail para siempre. */
    public LocalDateTime venceEn() {
        return creadoEn.plusMinutes(15);
    }

    public boolean vencido() {
        return LocalDateTime.now().isAfter(venceEn());
    }
}
