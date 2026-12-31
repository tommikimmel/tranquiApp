package com.tranqui.app.service;

import com.tranqui.app.eventos.OutboxPublisher;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.ConceptoSolicitadoData;
import org.springframework.beans.factory.annotation.Value;
import com.tranqui.app.model.EstadoPago;
import com.tranqui.app.model.SolicitudDocumento;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.model.dto.SolicitarConceptoDto;
import com.tranqui.app.repository.SolicitudDocumentoRepository;
import com.tranqui.app.repository.UsuarioRepository;
import jakarta.persistence.EntityNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Service
public class ConceptoService {

    private static final Logger log = LoggerFactory.getLogger(ConceptoService.class);

    // Lo que entra en la columna (12 dígitos, 2 decimales).
    private static final BigDecimal PRECIO_MAXIMO = new BigDecimal("9999999999.99");

    @Autowired
    private SolicitudDocumentoRepository solicitudRepository;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private MercadoPagoService mercadoPagoService;

    @Autowired
    private OutboxPublisher outboxPublisher;

    // Fase 4: con true la preferencia la crea el servicio de pagos (profesionales.concepto.solicitado).
    @Value("${pagos.externo:false}")
    private boolean pagosExterno;

    @Transactional
    public SolicitudDocumento crearSolicitud(SolicitarConceptoDto dto, String pacienteEmail) {
        Usuario paciente = usuarioRepository.findByEmail(pacienteEmail)
                .orElseThrow(() -> new EntityNotFoundException("Paciente no encontrado"));

        if (dto.getMedicoId() == null) {
            throw new IllegalArgumentException("Falta el profesional al que le pedís el documento.");
        }
        if (dto.getTipoConcepto() == null) {
            throw new IllegalArgumentException("El tipo de documento es obligatorio.");
        }
        if (dto.getPrecio() == null || dto.getPrecio().signum() < 0 || dto.getPrecio().compareTo(PRECIO_MAXIMO) > 0) {
            throw new IllegalArgumentException("El precio del documento no es válido.");
        }

        Usuario medico = usuarioRepository.findById(dto.getMedicoId())
                .orElseThrow(() -> new EntityNotFoundException("Médico no encontrado"));

        SolicitudDocumento solicitud = SolicitudDocumento.builder()
                .paciente(paciente)
                .medico(medico)
                .tipoConcepto(dto.getTipoConcepto())
                .precio(dto.getPrecio())
                .estado(EstadoPago.PENDIENTE)
                .build();

        solicitud = solicitudRepository.save(solicitud);
        if (pagosExterno) {
            outboxPublisher.publicar(
                    Topicos.PROFESIONALES_CONCEPTO_SOLICITADO_V1,
                    "solicitud",
                    String.valueOf(solicitud.getId()),
                    1,
                    new ConceptoSolicitadoData(
                            solicitud.getId(),
                            paciente.getId(),
                            medico.getId(),
                            solicitud.getTipoConcepto() != null ? solicitud.getTipoConcepto().toString() : null,
                            solicitud.getPrecio(),
                            MercadoPagoService.tituloCobroConcepto(solicitud)));
        }
        return solicitud;
    }

    public String generarCheckoutUrl(SolicitudDocumento solicitud) {
        if (pagosExterno) {
            // El link llega por pagos.checkout.creado y se pide a GET /api/payments/checkout/doc-{id}.
            return "";
        }
        try {
            return mercadoPagoService.crearPreferenciaDocumento(solicitud);
        } catch (IllegalStateException e) {
            // Preserve the type so GlobalExceptionHandler maps it to a clean 409 with this
            // exact message, instead of it getting wrapped below into an opaque 500.
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("Error al generar la preferencia de pago en Mercado Pago: " + e.getMessage(), e);
        }
    }

    @Transactional
    public SolicitudDocumento emitirDocumento(Long solicitudId, String urlDescarga, String medicoEmail) {
        SolicitudDocumento solicitud = solicitudRepository.findById(solicitudId)
                .orElseThrow(() -> new EntityNotFoundException("Solicitud no encontrada"));

        // Guard safety: ensure the authenticated doctor is the one who was assigned to the request
        if (!solicitud.getMedico().getEmail().equals(medicoEmail)) {
            throw new SecurityException("No está autorizado para emitir este documento");
        }

        if (solicitud.getEstado() != EstadoPago.APROBADO) {
            throw new IllegalStateException("El documento no ha sido abonado");
        }

        solicitud.setEmitido(true);
        solicitud.setUrlDescarga(urlDescarga);
        solicitud.setFechaEmision(LocalDateTime.now());
        
        enviarChatDocumento(solicitud);

        return solicitudRepository.save(solicitud);
    }

    private void enviarChatDocumento(SolicitudDocumento solicitud) {
        log.info("Enviando documento firmado vía chat seguro al paciente {}. Tipo: {}, Enlace: {}", 
                 solicitud.getPaciente().getNombre(), solicitud.getTipoConcepto(), solicitud.getUrlDescarga());
    }
}
