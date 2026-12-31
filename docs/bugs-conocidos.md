# Bugs conocidos

Errores detectados y todavía sin arreglar. Al arreglar uno, se saca de esta lista (y queda en el
`CHANGELOG.md`).

## 1. A una psicóloga se le ofrecen acciones de recetas

- **Dónde:** "Acciones rápidas" del Inicio (`DashboardHome.tsx`, "Emitir receta" e "Historia
  clínica") y la ficha del paciente en `PatientsView.tsx` ("Emitir Receta").
- **Qué pasa:** se muestran aunque el plan del profesional no incluye recetas (y la emisión de
  recetas está deshabilitada en general).
- **Arreglo probable:** ocultarlas con el mismo criterio que el menú lateral (`canUseRecetas`).
