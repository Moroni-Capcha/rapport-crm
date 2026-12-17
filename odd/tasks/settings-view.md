# Settings View para DigiHME

## Specs

- S1: Crear vista SettingsView accesible desde ícono engranaje en sidebar (`ToolSidebar.tsx`) y desde menú de perfil (`ProfileMenu.tsx`).
- S2: Agregar `settings` al State del store con estructura:
  ```ts
  interface Settings {
    profile: { name: string; role: string }; // default "Andrea Paz", "Head of Sales"
    company: { name: string; ruc: string; address: string; email: string; phone: string; web: string; logo: string }; // logo es data URL, name default "DigiHME"
    currency: 'PEN' | 'USD'; // default 'PEN'
    rateCard: Record<QuoteRole, number>; // editable, inicializa con valores actuales de RATE_CARD
    paymentPlan: number[]; // porcentajes que suman 100, default [30, 40, 30]
    defaultIncludeTax: boolean; // IGV incluido por defecto
    team: Array<{ id: string; name: string; role: string }>; // lista editable de personas
  }
  ```
- S3: Subir clave de localStorage a `rapport-state-v3`, migrar datos existentes.
- S4: `formatCurrency` en `lib/format.ts` debe usar la moneda de settings (PEN o USD) en toda la app. Necesita acceso al store o recibir currency como parámetro.
- S5: Reemplazar "Andrea Paz / Head of Sales" con `settings.profile.name` / `settings.profile.role` donde aparezca.
- S6: `ProposalDocument.tsx` debe mostrar logo y datos de empresa de settings en lugar de "Rapport".
- S7: El cotizador (`QuoteBuilder.tsx`) debe usar `settings.rateCard` en lugar de la constante `RATE_CARD`.
- S8: Los milestones deben usar `settings.paymentPlan` en lugar de la constante `PAYMENT_PLAN`.
- S9: `Quote.includeTax` debe defaultear a `settings.defaultIncludeTax` al crear cotización nueva.
- S10: `settings.team` debe usarse para seleccionar owner/responsables en deals y proyectos.
- S11: Todos los textos visibles con `t()` y traducciones en `src/i18n/en.ts`.
- S12: Tests para: reducer de settings, validación paymentPlan suma 100, formatCurrency con ambas monedas.

## Tasks

| ID | Specs | Route | Commit |
|----|-------|-------|--------|
| T1 | S2, S3 | inline | |
| T2 | S4 | inline | |
| T3 | S1, S5, S11 | inline | |
| T4 | S6, S7, S8, S9, S10 | inline | |
| T5 | S12 | inline | |

## Log

- L1: "Agrega una vista de Ajustes (accesible desde el ícono de engranaje de la barra lateral y desde el menú de perfil) guardada en el store y en localStorage (sube la versión de la clave de storage). Debe incluir: Mi perfil (nombre y cargo reemplazando Andrea Paz / Head of Sales), Empresa (nombre default DigiHME, RUC, dirección, email, teléfono, web, logo como data URL), Moneda (PEN default o USD, formatCurrency usa la elegida), Tarifario editable por rol (reemplaza RATE_CARD), Plan de pagos editable (reemplaza PAYMENT_PLAN, suma 100), IGV incluido por defecto, Equipo editable para elegir responsables. La propuesta impresa muestra logo y datos de empresa. Todos los textos con t() y traducción en en.ts. Tests para lógica nueva. Correr typecheck y tests."
