# Rapport en Supabase — base de datos multiusuario

Esta guía explica cómo crear la base de datos de Rapport en Supabase, cargar tu organización y comprobar que la seguridad funciona.

> Alcance: solo la base de datos. La app todavía guarda todo en `localStorage`. Conectarla con `supabase-js` y migrar los datos locales es otra tarea.

## Archivos

| Archivo | Qué hace | Cuándo se corre |
|---|---|---|
| `supabase/migrations/20261217174524_init_rapport.sql` | Tablas, triggers, RLS, vista `org_settings_public` y función `lose_deal()` | Una sola vez |
| `supabase/seed.sql` | Crea la organización **DigiHME**, sus ajustes y tu invitación de admin | Después de la migración (se puede repetir) |
| `supabase/tests/rls_check.sql` | Unos 100 controles de seguridad. Todo se deshace al final | Cuando quieras comprobar la seguridad |

## Cómo funciona el acceso

1. Solo entra quien tiene **invitación**. Un admin crea una fila en `invitations` con el email y el rol.
2. Cuando esa persona se registra **y confirma su email**, un trigger crea su `profile` en esa organización con ese rol. Con enlace mágico, la confirmación ocurre en el primer login, y el trigger también se dispara ahí.
3. Si el email no está invitado, no se crea ningún perfil y la persona no ve nada.
4. Si la persona ya tenía cuenta antes de ser invitada, recibe el perfil en cuanto el admin la invita.

### Permisos por rol

Todo queda siempre dentro de la propia organización.

| Tabla | Admin | Seller |
|---|---|---|
| `organizations` | leer, renombrar | leer |
| `profiles` | leer, cambiar roles, quitar miembros | leer compañeros, editar su propio nombre |
| `invitations` | todo | — |
| `org_settings` | todo | — (lee `org_settings_public`) |
| `org_settings_public` (vista) | leer | leer: moneda, tarifario, IGV, plan de pagos, datos de la empresa |
| `customers` | todo | leer, crear, editar (no borrar) |
| `deals` | todo | leer todo el pipeline, crear a su nombre, editar solo los suyos |
| `lose_deal(deal_id, motivo)` | cualquier deal | solo sus deals |
| `projects` | todo | leer |
| `project_billing` (hitos, facturas) | todo | — |
| `events` (agenda) | todo | leer, crear, editar y borrar solo los suyos |
| `lost_deals` | todo | leer solo los suyos |

### Decisiones de diseño

- **Los montos de facturación van aparte.** RLS filtra filas, no columnas. Por eso los `milestones` de un proyecto viven en `project_billing` (una fila por proyecto), que solo ve el admin. `projects` no tiene columna `milestones`.
- **Perder un deal es una sola operación.** `select lose_deal('<deal_id>', 'motivo')` copia el deal a `lost_deals` y lo borra del pipeline. Un seller no puede borrar deals directamente.
- **El seller ve una vista de los ajustes, nunca la tabla.** `org_settings_public` se ejecuta con los permisos de su dueño y filtra por la organización de quien consulta. El *Security Advisor* de Supabase la marca como "Security Definer View": es intencional. Desde la API es de solo lectura.
- **`owner_id` reemplaza a `owner`.** En la app, `owner` es un nombre. En la base es el `id` del perfil, porque la RLS necesita una identidad real.
- **`organization_id` y `created_by` los llena la base.** No se pueden falsificar ni cambiar después.
- **Siempre queda al menos un admin.** No se puede degradar ni borrar al último admin de una organización.
- **Nadie cambia el `id` ni el `email` de un perfil.** Desde la API solo se pueden editar `full_name` y, si sos admin, `role`. Si se pudiera cambiar el `id`, un usuario podría pasarle su acceso a otra cuenta no invitada.
- **Para quitar a un miembro que tiene deals o deals perdidos (`lost_deals`),** primero hay que reasignárselos a otra persona. Lo mismo vale para borrar su usuario desde **Authentication → Users**.
- **Sin `TRUNCATE` desde la API.** Se le quita a `authenticated` porque la RLS no lo controla.
- **`organizations` no tiene `organization_id`:** su `id` cumple ese papel.

## Paso a paso en el SQL Editor

### 0. Antes de empezar

1. Creá el proyecto en [supabase.com](https://supabase.com/dashboard). Usa Postgres 15 o superior, que es lo normal en proyectos nuevos.
2. En **Authentication → Sign In / Providers → Email**, dejá activado **Confirm email**.
   Es importante: si lo desactivás, cualquiera podría registrarse con el email de un invitado sin ser su dueño y entrar con ese rol.

### 1. Correr la migración

1. En el menú izquierdo, abrí **SQL Editor** y hacé clic en **New query**.
2. Abrí `supabase/migrations/20261217174524_init_rapport.sql`, copiá **todo** el contenido y pegalo.
3. Hacé clic en **Run** (o Ctrl/Cmd + Enter). Deberías ver *Success. No rows returned*.
   - El script va dentro de `begin … commit`: si algo falla, no se aplica nada.
   - Se corre **una sola vez**. Si lo repetís, falla con `type "app_role" already exists`. Eso no rompe nada.
4. Comprobá el resultado:
   - En **Database → Tables** (esquema `public`) deberías ver las 10 tablas con **RLS enabled**.
   - En **Database → Policies** (en algunas versiones del panel, **Authentication → Policies**) aparecen las políticas de cada tabla.

### 2. Cargar DigiHME y tu invitación

1. Abrí una **New query** y pegá `supabase/seed.sql`.
2. En la línea `admin_email text := 'TU_EMAIL_AQUI';`, reemplazá `TU_EMAIL_AQUI` por tu email.
   Si te olvidás, el script se detiene con *Edit seed.sql: set admin_email to your real email*.
3. Hacé clic en **Run**. El resultado muestra `DigiHME | tu email | admin | (vacío)`.

### 3. Entrar como admin

1. Registrate con ese email: desde la app cuando esté conectada, o desde **Authentication → Users → Add user → Send invitation**.
2. Confirmá el email con el enlace que te llega.
3. Comprobá en el SQL Editor:

   ```sql
   select p.email, p.role, o.name
   from public.profiles p join public.organizations o on o.id = p.organization_id;
   ```

   Tenés que aparecer como `admin` de `DigiHME`.

### 4. Invitar a tu equipo

Una vez que la app esté conectada, lo hace un admin desde la app. Mientras tanto, desde el SQL Editor:

```sql
insert into public.invitations (organization_id, email, role)
select id, 'vendedor@digihme.com', 'seller' from public.organizations where name = 'DigiHME';
```

### 5. Comprobar la seguridad (tests)

1. Abrí una **New query**, pegá **todo** `supabase/tests/rls_check.sql` y hacé clic en **Run**.
   Si el editor te avisa de una *destructive operation*, confirmá: es por los `delete`/`truncate` de prueba, que se deshacen al final.
2. Si todo está bien, el resultado final dice **`ALL RLS CHECKS PASSED — nothing was saved (rolled back)`**.
3. Si una regla falla, el script se detiene con `RLS CHECK FAILED: <regla>`. Ese texto dice qué política revisar.

Qué hace el script:

- Crea dos organizaciones de prueba, siete usuarios y datos de prueba (emails `@rls-test.invalid`).
- Se hace pasar por cada usuario igual que lo hace la API (`role authenticated` + JWT con su `sub`) y comprueba cada permiso.
- Al final hace `rollback`, así que no queda nada en tu base.

Corrélo de nuevo cada vez que cambies una política.

> No pruebes la RLS desde el **Table Editor**: usa el rol `postgres`, que se salta la RLS y ve todo.

### Con la Supabase CLI (opcional)

Si más adelante usás la CLI, los archivos ya están donde la CLI los busca:

```bash
supabase init               # solo la primera vez: crea supabase/config.toml
supabase link --project-ref <tu-ref>
supabase db push            # aplica supabase/migrations/
```

- `supabase db reset`, en local, corre `supabase/seed.sql` automáticamente. Antes completá tu email ahí, porque si no, el seed se detiene.
- `rls_check.sql` **no** es un test de pgTAP: no lo corras con `supabase test db`, porque lo interpretaría mal. Corrélo en el SQL Editor o con `psql "$DATABASE_URL" -f supabase/tests/rls_check.sql`.

## Lista de verificación

`rls_check.sql` cubre todos estos puntos. La lista sirve para revisarlos a mano, por ejemplo desde la app cuando esté conectada.

**Registro e invitaciones**
- [ ] Un email invitado que se registra y confirma recibe el perfil con el rol de la invitación.
- [ ] Con enlace mágico, el perfil aparece en el primer login (al confirmar).
- [ ] Un email sin invitación no ve nada en ninguna tabla.
- [ ] El email de la invitación se compara sin distinguir mayúsculas ni espacios.
- [ ] Invitar a alguien que ya tenía cuenta le da acceso inmediato.

**Aislamiento**
- [ ] Un admin de otra organización no ve ni modifica nada de DigiHME.
- [ ] Sin sesión (`anon`) no se lee ninguna tabla.

**Seller**
- [ ] Lee el pipeline completo, los clientes, la agenda, los proyectos y a sus compañeros.
- [ ] No lee `org_settings`, pero sí `org_settings_public`: moneda, tarifario, IGV, plan de pagos y empresa, sin el equipo.
- [ ] No puede modificar `org_settings` ni la vista.
- [ ] No lee ni escribe `project_billing` (hitos y facturas).
- [ ] Crea deals a su nombre y no puede crearlos a nombre de otro.
- [ ] Edita solo sus deals y no puede pasárselos a otro.
- [ ] No borra deals. `lose_deal()` funciona con los suyos y falla con los ajenos.
- [ ] En `lost_deals` ve solo los suyos y no puede escribir directamente.
- [ ] Crea y edita clientes, pero no los borra.
- [ ] Crea eventos, y edita y borra solo los que creó.
- [ ] No ve invitaciones ni puede invitar.
- [ ] Edita su nombre, pero no puede darse el rol de admin ni cambiar el `id` o el `email` de su perfil.
- [ ] No puede hacer `TRUNCATE` de ninguna tabla.

**Admin**
- [ ] Lee y escribe todo dentro de su organización: ajustes, facturación, proyectos, deals ajenos, invitaciones.
- [ ] No puede escribir en otra organización ni mover filas a otra.
- [ ] No puede degradar al último admin.
