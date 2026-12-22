# Supabase schema for Rapport (multi-user, RLS)

Initial Supabase migration (tables, signup trigger, RLS), seed for DigiHME, SQL-Editor-runnable RLS checks and a step-by-step guide.
Frontend wiring (supabase-js) and localStorage data migration are out of scope.

## Specs

- S1 Tables: "organizations, profiles (id = auth.users.id, organization_id, full_name, role 'admin' | 'seller'), invitations (email, role, organization_id), customers, deals, projects, events, lost_deals y org_settings (ajustes de empresa, moneda, tarifario, plan de pagos, IGV, en jsonb). Usa columnas jsonb para las listas anidadas (services, segments, activities, quote, milestones) para no complicar el modelo. Todas las tablas con organization_id, created_at, updated_at y created_by."
- S2 Signup trigger: "cuando un usuario nuevo se registra, si su email está en invitations, crea su profile en esa organización con ese rol; si no está invitado, no tiene acceso a nada." Plus (L2): "asegúrate de que el trigger de registro también se dispare cuando el email se confirma después (AFTER INSERT OR UPDATE OF email_confirmed_at), porque con enlace mágico la confirmación ocurre al primer login."
- S3 RLS: "Row Level Security en todas las tablas: solo miembros de la misma organización leen sus datos. Admin puede todo. Seller puede leer pipeline, clientes, agenda y proyectos; crear deals; editar solo deals donde es owner; NO puede leer ni escribir org_settings, ni los montos de facturación de projects (milestones), ni lost_deals de otros."
- S4 Seed: "Un script de semilla que cree la organización \"DigiHME\" y una invitación admin para mi email (déjalo como variable para que yo la complete)."
- S5 Guide: "Explícame paso a paso cómo correr la migración en el SQL Editor de Supabase."
- S6 Tests: "Escribe tests SQL o al menos una lista de verificación para comprobar que las políticas funcionan."
- S7 Milestones (L2): "Tabla aparte project_billing (recomendado)" — milestones jsonb in its own admin-only table.
- S8 Seller extras (L2): "Marcar SUS deals como perdidos, Crear clientes, Crear eventos en la agenda".
- S9 Seller settings view (L2): "Vista de solo lectura para el seller con moneda, tarifario, IGV, plan de pagos y también los datos de la empresa (nombre, RUC, dirección, email, teléfono, web y logo), porque la propuesta impresa los necesita. Solo el admin puede modificar org_settings."
- S10 Extra checks (L2): "Agrega a rls_check.sql pruebas para lose_deal, para los eventos del seller (crear, editar y borrar solo los suyos), para que el seller cree y edite clientes pero no los elimine, y para que el seller lea pero no modifique org_settings."

## Tasks

- [x] T1 — S1, S2, S3, S7, S8, S9 — migration `supabase/migrations/*_init_rapport.sql` — inline — commit: 176de21
- [x] T2 — S6, S10 — `supabase/tests/rls_check.sql` (BEGIN…ROLLBACK, raises on failure) — inline, same commit as T1 — commit: 176de21
- [x] T3 — S4 — `supabase/seed.sql` (admin email variable, idempotent) — inline — commit: 0948c24
- [x] T4 — S5, S6 — `docs/SUPABASE.md` (SQL Editor steps + manual checklist) — inline — commit: 0948c24
- [ ] T5 — all — run migration+seed+checks against a local Postgres harness with stubbed `auth`; independent verify (Risk item 2: security); native review — commit: n/a

## Log

- L1 (user, original request): "Primero muéstrame el plan y espera mi aprobación.

Vamos a pasar Rapport a Supabase para que lo use mi equipo. Crea una migración SQL en supabase/migrations/ con:
- Tablas: organizations, profiles (id = auth.users.id, organization_id, full_name, role 'admin' | 'seller'), invitations (email, role, organization_id), customers, deals, projects, events, lost_deals y org_settings (ajustes de empresa, moneda, tarifario, plan de pagos, IGV, en jsonb). Usa columnas jsonb para las listas anidadas (services, segments, activities, quote, milestones) para no complicar el modelo. Todas las tablas con organization_id, created_at, updated_at y created_by.
- Un trigger: cuando un usuario nuevo se registra, si su email está en invitations, crea su profile en esa organización con ese rol; si no está invitado, no tiene acceso a nada.
- Row Level Security en todas las tablas: solo miembros de la misma organización leen sus datos. Admin puede todo. Seller puede leer pipeline, clientes, agenda y proyectos; crear deals; editar solo deals donde es owner; NO puede leer ni escribir org_settings, ni los montos de facturación de projects (milestones), ni lost_deals de otros.
- Un script de semilla que cree la organización \"DigiHME\" y una invitación admin para mi email (déjalo como variable para que yo la complete).
Explícame paso a paso cómo correr la migración en el SQL Editor de Supabase. Escribe tests SQL o al menos una lista de verificación para comprobar que las políticas funcionan."
- L2 (user, plan approval answers): "1. Tabla aparte project_billing (recomendado). 2. Marcar SUS deals como perdidos, Crear clientes, Crear eventos en la agenda. 3. Vista de solo lectura para el seller con moneda, tarifario, IGV, plan de pagos y también los datos de la empresa (nombre, RUC, dirección, email, teléfono, web y logo), porque la propuesta impresa los necesita. Solo el admin puede modificar org_settings. 4. Aprobado con estas respuestas, implementá. Además: asegúrate de que el trigger de registro también se dispare cuando el email se confirma después (AFTER INSERT OR UPDATE OF email_confirmed_at), porque con enlace mágico la confirmación ocurre al primer login. Agrega a rls_check.sql pruebas para lose_deal, para los eventos del seller (crear, editar y borrar solo los suyos), para que el seller cree y edite clientes pero no los elimine, y para que el seller lea pero no modifique org_settings."
- L3 (decision): auth.users trigger acts only once email_confirmed_at is set (prevents claiming an invited email without owning it). Seller "edit customers" = any customer of the org; seller events = own (created_by). lose_deal = RPC that inserts the lost_deal and deletes the deal atomically (superseded: was SECURITY INVOKER; now SECURITY DEFINER with explicit org + admin-or-owner checks, so sellers get no direct DELETE on deals). org_settings stays a single `settings jsonb` mirroring `Settings`; sellers read `org_settings_public` (no team/profile/lastBackupAt), never the base table.
- L4 (evidence, independent verify): 99 checks + 24/24 mutations passed, but B1: a seller could `update profiles set id = <uninvited auth user>` and hand over its access (table-wide UPDATE grant). Fixed with column-level grant `update (full_name, role)` on profiles; also revoked TRUNCATE/REFERENCES/TRIGGER from authenticated (A2); docs A3-A5 applied. RED observed for the new tests before the fix; after: 104 checks, 26/26 mutations killed (PGlite harness with stubbed Supabase auth, outside the repo). Not verified: hosted Supabase SQL Editor run (needs the user's project).
- L5 (slices): 176de21 = schema + RLS + checks (~1000 lines, security, kept as one unit because tests belong with the policies they pin); 0948c24 = seed + docs. Above the ~400-line guideline; delivery shape (one PR vs chained) is the user's call when publishing.
- L6 (native review): ran `gentle-ai sync` as the provider's managed_assets_outdated continuation; review started (lineage review-df449fe51560fb76, base 053d606, lenses risk/resilience/reliability, forecast 3 model runs via pi_host_relay) but blocked: "no model is configured for review-risk" — user must assign a model in the agent model routing config, then resume the lineage. T5 stays open on that.
- L7 (user): "Salta la revisión nativa por ahora. Muéstrame la línea que agregaste en CLAUDE.md y haz push de la rama feat/supabase-schema a GitHub, sin PR ni merge a main." — native review left undone for this candidate (lineage review-42da88756482dd68 stays open, unreviewed); branch pushed, no PR, no merge.
