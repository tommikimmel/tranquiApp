package com.tranqui.profesionales.perfil;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.eventos.data.PerfilProfesionalData;
import com.tranqui.eventos.data.TarifasProfesionalData.Tarifa;
import com.tranqui.profesionales.datos.Profesionales.Profesional;
import com.tranqui.profesionales.datos.Tarifas;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Las reglas de los datos del perfil. El autoguardado manda el perfil entero en cada cambio, así que solo se valida lo
 * que cambió: un perfil viejo con un dato inválido tiene que poder seguir guardando los demás.
 */
final class ValidacionPerfil {

    private static final int MAYORIA_DE_EDAD = 18;
    // Sin fecha de nacimiento no hay edad con qué comparar.
    private static final int EXPERIENCIA_MAXIMA = 80;
    private static final int MATRICULA_MAXIMA = 999_999_999;
    private static final int[] PESOS_CUIL = {5, 4, 3, 2, 7, 6, 5, 4, 3, 2};
    private static final Pattern ANIO = Pattern.compile("(?<!\\d)\\d{4}(?!\\d)");
    private static final ObjectMapper JSON = new ObjectMapper();

    private ValidacionPerfil() {}

    static void validar(Profesional guardado, List<Tarifa> tarifasGuardadas, MedicoDto dto) {
        PerfilProfesionalData perfil = guardado.perfil();
        LocalDate nacimiento = dto.fechaNacimiento();
        if (nacimiento != null && !nacimiento.equals(guardado.fechaNacimiento())
                && (nacimiento.isBefore(LocalDate.of(1900, 1, 1)) || edad(nacimiento) < MAYORIA_DE_EDAD)) {
            throw new IllegalArgumentException("La fecha de nacimiento no es válida: tenés que ser mayor de edad.");
        }
        if (dto.cuil() != null && !dto.cuil().equals(guardado.cuil()) && !cuilValido(dto.cuil())) {
            throw new IllegalArgumentException("El CUIL no es válido: revisá los 11 números.");
        }
        // Si solo cambió la fecha de nacimiento, se exige que la experiencia cierre únicamente si antes cerraba.
        Integer anios = dto.aniosExperiencia();
        if (!experienciaCoherente(anios, nacimiento) && (!Objects.equals(anios, perfil.aniosExperiencia())
                || experienciaCoherente(anios, guardado.fechaNacimiento()))) {
            throw new IllegalArgumentException("Los años de experiencia no coinciden con tu edad.");
        }
        if (dto.experiencia() != null && !dto.experiencia().equals(perfil.experiencia())) {
            validarExperienciaLaboral(dto.experiencia());
        }
        if (dto.matriculaInfo() != null) {
            validarMatricula(dto.matriculaInfo().numero(), perfil.matriculaNumero(), "El número de matrícula");
            if (dto.matriculaInfo().asociada() != null) {
                validarMatricula(dto.matriculaInfo().asociada().numero(), perfil.matriculaAsocNumero(),
                        "El número de matrícula asociada");
            }
        }
        if (dto.price() != null && fueraDeRango(dto.price())) {
            throw new IllegalArgumentException("El precio de la consulta no es válido.");
        }
        if (dto.tariffs() != null) {
            validarTarifas(tarifasGuardadas, dto.tariffs());
        }
    }

    private static int edad(LocalDate nacimiento) {
        return Period.between(nacimiento, LocalDate.now()).getYears();
    }

    private static boolean experienciaCoherente(Integer anios, LocalDate nacimiento) {
        return anios == null
                || (anios >= 0 && anios <= (nacimiento != null ? edad(nacimiento) - MAYORIA_DE_EDAD : EXPERIENCIA_MAXIMA));
    }

    private static boolean cuilValido(long cuil) {
        String digitos = String.valueOf(cuil);
        if (!digitos.matches("\\d{11}")) {
            return false;
        }
        int suma = 0;
        for (int i = 0; i < PESOS_CUIL.length; i++) {
            suma += (digitos.charAt(i) - '0') * PESOS_CUIL[i];
        }
        // Con resto 1 el verificador daría 10: ese CUIL no existe.
        return (11 - suma % 11) % 11 == digitos.charAt(10) - '0';
    }

    private static void validarExperienciaLaboral(String experiencia) {
        JsonNode lista;
        try {
            lista = JSON.readTree(experiencia);
        } catch (JsonProcessingException e) {
            return; // Los perfiles viejos la tienen en texto libre.
        }
        int actual = LocalDate.now().getYear();
        for (JsonNode lugar : lista) {
            Matcher anios = ANIO.matcher(lugar.path("desde").asText() + " " + lugar.path("hasta").asText());
            while (anios.find()) {
                if (Integer.parseInt(anios.group()) > actual) {
                    throw new IllegalArgumentException("La experiencia laboral no puede tener años futuros (" + anios.group() + ").");
                }
            }
        }
    }

    private static void validarMatricula(Integer numero, Integer guardado, String campo) {
        if (numero != null && !numero.equals(guardado) && (numero <= 0 || numero > MATRICULA_MAXIMA)) {
            throw new IllegalArgumentException(campo + " tiene que tener solo números, hasta 9 dígitos.");
        }
    }

    private static void validarTarifas(List<Tarifa> guardadas, List<MedicoDto.TarifaDto> enviadas) {
        Map<String, Tarifa> porId = guardadas.stream().collect(Collectors.toMap(Tarifa::servicioId, Function.identity()));
        for (MedicoDto.TarifaDto t : enviadas) {
            if (t == null) {
                throw new IllegalArgumentException("Hay un servicio vacío en la lista de honorarios.");
            }
            if (t.id() == null || t.id().isBlank() || t.id().length() > 50) {
                throw new IllegalArgumentException("Un servicio no tiene un identificador válido.");
            }
            // La columna no admite null, y un servicio visible no puede quedar sin nombre ni gratis.
            boolean exigirCompleto = t.enabled() && !igual(porId.get(t.id()), t);
            if (t.label() == null || t.label().length() > 100 || (exigirCompleto && t.label().isBlank())) {
                throw new IllegalArgumentException("El nombre del servicio es obligatorio y puede tener hasta 100 caracteres.");
            }
            if (t.price() == null || precioInvalido(t.price(), exigirCompleto)
                    || precioInvalido(t.precioOnline(), exigirCompleto) || precioInvalido(t.precioPresencial(), exigirCompleto)) {
                throw new IllegalArgumentException("El precio de \"" + t.label() + "\" tiene que ser mayor a 0 y menor a 10.000 millones.");
            }
            if (t.obraSocial() != null && t.obraSocial().trim().length() > 100) {
                throw new IllegalArgumentException("La obra social de \"" + t.label() + "\" puede tener hasta 100 caracteres.");
            }
        }
    }

    private static boolean precioInvalido(BigDecimal precio, boolean mayorACero) {
        return precio != null && (fueraDeRango(precio) || (mayorACero && precio.compareTo(new BigDecimal("0.01")) < 0));
    }

    private static boolean fueraDeRango(BigDecimal monto) {
        return monto.signum() < 0 || monto.compareTo(Tarifas.MONTO_MAXIMO) > 0;
    }

    private static boolean igual(Tarifa guardada, MedicoDto.TarifaDto t) {
        return guardada != null && guardada.habilitado() == t.enabled() && Objects.equals(guardada.label(), t.label())
                && mismoMonto(guardada.precio(), t.price()) && mismoMonto(guardada.precioOnline(), t.precioOnline())
                && mismoMonto(guardada.precioPresencial(), t.precioPresencial());
    }

    private static boolean mismoMonto(BigDecimal a, BigDecimal b) {
        return a == null || b == null ? a == b : a.compareTo(b) == 0;
    }
}
