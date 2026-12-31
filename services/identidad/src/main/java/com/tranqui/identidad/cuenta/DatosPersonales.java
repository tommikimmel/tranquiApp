package com.tranqui.identidad.cuenta;

import com.tranqui.identidad.datos.Usuario;
import com.tranqui.identidad.interno.Validaciones;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/** Las reglas de los datos personales que carga el propio usuario: registro, completar perfil y Mi Cuenta. */
public final class DatosPersonales {

    // "Otro" lo guarda el perfil del profesional.
    private static final Set<String> SEXOS = Set.of("M", "F", "X", "Otro");
    private static final Set<String> TIPOS_DOCUMENTO = Set.of("DNI", "LC", "LE", "PASAPORTE");

    private DatosPersonales() {
    }

    /**
     * Valida {@code nuevo} y tira todos los errores juntos. Con {@code actual} se miran solo los datos que cambian: Mi
     * Cuenta manda la cuenta entera en cada autoguardado, y una cuenta vieja con datos incompletos o mal cargados tiene
     * que poder guardar los demás. Sin {@code actual} (null) se miran todos.
     */
    public static void validar(Usuario nuevo, Usuario actual) {
        Usuario antes = actual != null ? actual : Usuario.builder().build();
        List<String> errores = new ArrayList<>();

        if (vacio(nuevo.nombre()) && (actual == null || !vacio(antes.nombre()))) {
            errores.add("el nombre es obligatorio");
        }
        if (vacio(nuevo.apellido()) && (actual == null || !vacio(antes.apellido()))) {
            errores.add("el apellido es obligatorio");
        }
        if (cambia(nuevo.nombre(), antes.nombre()) && nuevo.nombre().matches("(?s).*[<>].*")) {
            errores.add("el nombre no puede tener los signos < ni >");
        }
        if (cambia(nuevo.apellido(), antes.apellido()) && nuevo.apellido().matches("(?s).*[<>].*")) {
            errores.add("el apellido no puede tener los signos < ni >");
        }
        LocalDate nacimiento = nuevo.fechaNacimiento();
        if (nacimiento != null && !nacimiento.equals(antes.fechaNacimiento())
                && (!nacimiento.isBefore(LocalDate.now()) || nacimiento.getYear() < 1900)) {
            errores.add("la fecha de nacimiento tiene que ser anterior a hoy y posterior a 1900");
        }
        if (cambia(nuevo.sexo(), antes.sexo()) && !SEXOS.contains(nuevo.sexo())) {
            errores.add("el sexo no es válido");
        }
        if (cambia(Validaciones.conPrefijo(nuevo.telefono()), Validaciones.conPrefijo(antes.telefono()))
                && !(nuevo.telefono().matches("[\\d\\s()+.-]*") && Validaciones.telefonoValido(nuevo.telefono()))) {
            errores.add("el teléfono debe contener solo números, entre 6 y 15 dígitos");
        }
        validarDocumento(nuevo, antes, errores);

        if (!errores.isEmpty()) {
            throw new IllegalArgumentException("Datos inválidos: " + String.join("; ", errores) + ".");
        }
    }

    /** Las reglas del checkout. Puede faltar una de las dos partes: el autoguardado las manda de a una. */
    private static void validarDocumento(Usuario nuevo, Usuario antes, List<String> errores) {
        String tipo = vacio(nuevo.tipoDocumento()) ? "" : nuevo.tipoDocumento().trim().toUpperCase();
        boolean cambiaTipo = cambia(nuevo.tipoDocumento(), antes.tipoDocumento());
        if (cambiaTipo && !TIPOS_DOCUMENTO.contains(tipo)) {
            errores.add("el tipo de documento debe ser DNI, LC, LE o Pasaporte");
            return;
        }
        Integer numero = nuevo.numeroDocumento();
        if (numero == null || (!cambiaTipo && numero.equals(antes.numeroDocumento()))) {
            return;
        }
        boolean dni = "DNI".equals(tipo);
        if (!String.valueOf(numero).matches(dni ? "\\d{7,8}" : "\\d{6,12}")) {
            errores.add("el número de documento debe tener " + (dni ? "7 u 8 dígitos" : "entre 6 y 12 dígitos"));
        }
    }

    private static boolean cambia(String nuevo, String antes) {
        return !vacio(nuevo) && !Objects.equals(nuevo, antes);
    }

    private static boolean vacio(String s) {
        return s == null || s.isBlank();
    }
}
