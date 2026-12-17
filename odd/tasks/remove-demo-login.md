# Quitar login falso, "Cerrar sesión" y referencias a "Demo"

## Specs

- S1: Eliminar `LoginScreen.tsx` y su uso en `App.tsx` (o el flujo que lo invoque); la app arranca directo en la vista principal.
- S2: Eliminar la opción "Cerrar sesión" de `ProfileMenu.tsx` (y cualquier lógica de logout asociada en el store/App).
- S3: Quitar el texto "Demo" donde aparezca en la UI (buscar en todo `src/` strings con "Demo"/"demo" visibles al usuario, en `t()` y en `en.ts`).
- S4: El título de la pestaña del navegador (`index.html` `<title>` o donde se setee dinámicamente) debe usar `settings.company.name`.
- S5: El logo/nombre en la barra superior (`TopNav.tsx`) debe usar `settings.company.name` y `settings.company.logo` en lugar del branding "Rapport" fijo.
- S6: Correr `npm run typecheck`, `npm test` y `npm run build` al finalizar.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S1, S2 | inline | |
| T2 | S3 | inline | |
| T3 | S4, S5 | inline | |
| T4 | S6 | inline | |

## Log

- L1: "Esto será solo para mi uso: elimina la pantalla de login falsa y la opción 'Cerrar sesión', quita el texto 'Demo' donde aparezca, y cambia el título de la pestaña del navegador y el logo de la barra superior para que usen el nombre de mi empresa de Ajustes. Corre typecheck, tests y build."
