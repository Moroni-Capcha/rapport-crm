# CRUD completo de deals, projects y eventos

## Specs

- S1: En DealDrawer permitir editar todos los campos del deal: empresa, proyecto, valor, contacto (nombre, rol, email, teléfono), servicios, segmentos, prioridad, responsable (de settings.team), fuente, próximo paso.
- S2: En DealDrawer permitir eliminar el deal con confirmación dentro de la app.
- S3: En NewLeadModal al crear deal, permitir elegir cliente existente (de state.customers) o crear uno nuevo inline.
- S4: En ProjectsView agregar botón "Nuevo proyecto" que abra modal para crear proyecto manualmente (sin deal asociado).
- S5: Permitir editar proyecto existente (nombre, cliente, valor, fase, health, lead, team, fechas).
- S6: Permitir eliminar proyecto con confirmación dentro de la app.
- S7: En ScheduleView permitir editar evento existente (título, fecha, hora, tipo, deal asociado).
- S8: En ScheduleView permitir eliminar evento con confirmación dentro de la app.
- S9: Todos los textos con `t()` y traducciones en `src/i18n/en.ts`.
- S10: Tests para: acciones del reducer (deal/update completo, deal/delete, project/add, project/delete, event/update, event/delete).

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S1, S2, S9 | inline | |
| T2 | S3, S9 | inline | |
| T3 | S4, S5, S6, S9 | inline | |
| T4 | S7, S8, S9 | inline | |
| T5 | S10 | inline | |

## Log

- L1: "Permite editar completamente un deal desde su panel de detalle (empresa, proyecto, valor, contacto, servicios, segmentos, prioridad, responsable, fuente y próximo paso) y eliminarlo. Al crear un deal, que pueda elegir un cliente existente o crear uno nuevo. En Projects agrega 'Nuevo proyecto' manual y permite editar o eliminar proyectos. En Schedule permite editar y eliminar eventos. Usa confirmaciones dentro de la app. Corre typecheck y tests."
