package com.tranqui.app.service;

import com.tranqui.app.model.Usuario;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/** Las reglas de los datos personales de una cuenta: registro, completar perfil, Mi Cuenta, reserva y ficha. */
public final class DatosPersonales {

    // "Otro" lo guarda el perfil del profesional.
    private static final Set<String> SEXOS = Set.of("M", "F", "X", "Otro");
    private static final Set<String> TIPOS_DOCUMENTO = Set.of("DNI", "LC", "LE", "PASAPORTE");

    /** Los datos que se validan. Una copia: la entidad se modifica antes de poder comparar. */
    public record Datos(String nombre, String apellido, LocalDate fechaNacimiento, String sexo, String telefono,
                        String tipoDocumento, Integer numeroDocumento) {
        public static Datos de(Usuario u) {
            return new Datos(u.getNombre(), u.getApellido(), u.getFechaNacimiento(), u.getSexo(), u.getTelefono(),
                    u.getTipoDocumento(), u.getNumeroDocumento());
        }
    }

    private DatosPersonales() {
    }

    /**
     * Valida {@code usuario} y tira todos los errores juntos. Con {@code actual} se miran solo los datos que cambian: Mi
     * Cuenta manda la cuenta entera en cada autoguardado, y una cuenta vieja con datos incompletos o mal cargados tiene
     * que poder guardar los demás. Sin {@code actual} (null) se miran todos.
     */
    public static void validar(Usuario usuario, Datos actual) {
        Datos nuevo = Datos.de(usuario);
        Datos antes = actual != null ? actual : Datos.de(new Usuario());
        List<String> errores = new ArrayList<>();

        if (vacio(nuevo.nombre()) && (actual == null || !vacio(antes.nombre()))) {
            errores.add("el nombre es obligatorio");
        }
        if (vacio(nuevo.apellido()) && (actual == null || !vacio(antes.apellido()))) {
            errores.add("el apellido es obligatorio");
        }
        LocalDate nacimiento = nuevo.fechaNacimiento();
        if (nacimiento != null && !nacimiento.equals(antes.fechaNacimiento())
                && (!nacimiento.isBefore(LocalDate.now()) || nacimiento.getYear() < 1900)) {
            errores.add("la fecha de nacimiento tiene que ser anterior a hoy y posterior a 1900");
        }
        if (cambia(nuevo.sexo(), antes.sexo()) && !SEXOS.contains(nuevo.sexo())) {
            errores.add("el sexo no es válido");
        }
        if (cambia(conPrefijo(nuevo.telefono()), conPrefijo(antes.telefono()))
                && !(nuevo.telefono().matches("[\\d\\s()+.-]*") && telefonoValido(nuevo.telefono()))) {
            errores.add("el teléfono debe contener solo números, entre 6 y 15 dígitos");
        }
        validarDocumento(nuevo, antes, errores);
        tirar(errores);
    }

    /** Las reglas del checkout. Puede faltar una de las dos partes: el autoguardado las manda de a una. */
    private static void validarDocumento(Datos nuevo, Datos antes, List<String> errores) {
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

    /** Los textos no pueden superar el largo de su columna: se avisa cuál, en vez de fallar en la base. */
    public static void validarLargos(Usuario u) {
        List<String> errores = new ArrayList<>();
        largo(errores, "el mail", u.getEmail(), 150);
        largo(errores, "el nombre", u.getNombre(), 100);
        largo(errores, "el apellido", u.getApellido(), 100);
        largo(errores, "el teléfono", u.getTelefono(), 30);
        largo(errores, "el sexo", u.getSexo(), 10);
        largo(errores, "el tipo de documento", u.getTipoDocumento(), 20);
        largo(errores, "el DNI", u.getDni(), 20);
        largo(errores, "la dirección", u.getDireccion(), 255);
        largo(errores, "la calle", u.getDomicilioCalle(), 50);
        largo(errores, "el número del domicilio", u.getDomicilioNumero(), 6);
        largo(errores, "el piso", u.getDomicilioPiso(), 2);
        largo(errores, "el departamento", u.getDomicilioDpto(), 3);
        largo(errores, "el código postal", u.getDomicilioCodigoPostal(), 8);
        largo(errores, "la localidad", u.getDomicilioLocalidad(), 200);
        largo(errores, "la provincia", u.getDomicilioProvincia(), 200);
        largo(errores, "el país", u.getDomicilioPais(), 45);
        largo(errores, "la obra social", u.getObraSocial(), 100);
        largo(errores, "el número de afiliado", u.getNumAfiliado(), 50);
        largo(errores, "el dato ofuscado", u.getDatosOfuscado(), 10);
        largo(errores, "el número de la credencial", u.getCredencialPan(), 50);
        largo(errores, "el plan de la credencial", u.getCredencialPlan(), 50);
        largo(errores, "el token de la credencial", u.getCredencialToken(), 50);
        largo(errores, "la profesión", u.getProfession(), 30);
        largo(errores, "el título", u.getTitulo(), 50);
        largo(errores, "la especialidad", u.getSpecialty(), 100);
        largo(errores, "la matrícula", u.getMatricula(), 50);
        largo(errores, "el tipo de matrícula", u.getMatriculaTipo(), 20);
        largo(errores, "la provincia de la matrícula", u.getMatriculaProvincia(), 20);
        largo(errores, "el tipo de matrícula", u.getLicenseType(), 20);
        largo(errores, "el número de matrícula", u.getLicenseNumber(), 50);
        largo(errores, "la jurisdicción de la matrícula", u.getLicenseJurisdiction(), 100);
        largo(errores, "el CUIT", u.getCuit(), 20);
        largo(errores, "el tipo de identificación fiscal", u.getTaxIdType(), 20);
        largo(errores, "la identificación fiscal", u.getTaxId(), 30);
        largo(errores, "la razón social", u.getLegalName(), 200);
        largo(errores, "el domicilio fiscal", u.getFiscalAddress(), 255);
        tirar(errores);
    }

    private static void largo(List<String> errores, String campo, String valor, int maximo) {
        if (valor != null && valor.codePointCount(0, valor.length()) > maximo) {
            errores.add(campo + " no puede superar los " + maximo + " caracteres");
        }
    }

    private static void tirar(List<String> errores) {
        if (!errores.isEmpty()) {
            throw new IllegalArgumentException("Datos inválidos: " + String.join("; ", errores) + ".");
        }
    }

    /** Entre 6 y 15 dígitos, sin contar el +54. */
    public static boolean telefonoValido(String telefono) {
        return telefono.trim().replaceFirst("^\\+54\\s*", "").replaceAll("\\D", "").matches("\\d{6,15}");
    }

    private static String conPrefijo(String telefono) {
        return vacio(telefono) || telefono.trim().startsWith("+54") ? telefono : "+54 " + telefono.trim();
    }

    private static boolean cambia(String nuevo, String antes) {
        return !vacio(nuevo) && !Objects.equals(nuevo, antes);
    }

    private static boolean vacio(String s) {
        return s == null || s.isBlank();
    }
}
