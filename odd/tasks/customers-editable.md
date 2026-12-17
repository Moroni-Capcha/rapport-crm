# Clientes editables y reset de datos

## Specs

- S1: Mover CUSTOMERS de `src/data/customers.ts` al State del store como `customers: Customer[]`, persistido en localStorage.
- S2: En CustomersView agregar botón "Nuevo cliente" que abra modal para crear cliente.
- S3: Permitir editar cliente existente (click en fila o botón editar).
- S4: Permitir eliminar cliente con confirmación dentro de la app (modal propio, no `confirm()` del navegador).
- S5: En SettingsView agregar botón "Empezar desde cero" que borre deals, customers, projects, events, lost, dejando solo settings.
- S6: El botón S5 requiere confirmación clara dentro de la app (modal con texto explícito tipo "Esto borrará todos tus datos").
- S7: OverviewView debe mostrar estado vacío bonito cuando no haya deals ni projects.
- S8: GrowthView debe mostrar estado vacío bonito cuando no haya historial.
- S9: FinanceView debe mostrar estado vacío bonito cuando no haya projects con milestones.
- S10: Todos los textos con `t()` y traducciones en `src/i18n/en.ts`.
- S11: Tests para: reducer de customers (add/update/delete), acción reset.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S1 | inline | |
| T2 | S2, S3, S4, S10 | inline | |
| T3 | S5, S6, S10 | inline | |
| T4 | S7, S8, S9, S10 | inline | |
| T5 | S11 | inline | |

## Log

- L1: "Mueve los clientes (CUSTOMERS) al store para que sean editables. En Customers agrega 'Nuevo cliente' y permite editar y eliminar clientes (con confirmación dentro de la app, sin confirm() del navegador). Agrega en Ajustes un botón 'Empezar desde cero' que borre todos los datos de ejemplo (deals, clientes, proyectos, eventos, historial), con una confirmación clara. Que Overview, Growth y Finance muestren estados vacíos bonitos cuando no haya datos. Corre typecheck y tests."
