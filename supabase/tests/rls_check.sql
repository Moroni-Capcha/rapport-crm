-- ============================================================================
-- Rapport CRM — RLS checks
--
-- Paste the whole file in the Supabase SQL Editor and run it AFTER the
-- migration. It creates two test organizations and test users, signs in as
-- each of them and checks every rule. Everything runs inside a transaction
-- that is ROLLED BACK at the end: nothing is saved.
--
-- Passing:  the last result says "ALL RLS CHECKS PASSED".
-- Failing:  the script stops with  "RLS CHECK FAILED: <which rule>".
-- ============================================================================

begin;

-- ─────────────────────────────── Helpers (temporary) ───────────────────────────────

create function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'RLS CHECK FAILED: %', what;
  end if;
  raise notice 'ok - %', what;
end
$$;

-- Runs a statement and checks how many rows it affected.
create function pg_temp.affects(stmt text, expected integer, what text) returns void language plpgsql as $$
declare
  n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  perform pg_temp.ok(n = expected, format('%s (expected %s rows, got %s)', what, expected, n));
end
$$;

-- Runs a statement that must fail with the given SQLSTATE.
create function pg_temp.fails(stmt text, state text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate = state then
      raise notice 'ok - %', what;
      return;
    end if;
    raise exception 'RLS CHECK FAILED: % (expected SQLSTATE %, got %: %)', what, state, sqlstate, sqlerrm;
  end;
  raise exception 'RLS CHECK FAILED: % (the statement succeeded)', what;
end
$$;

-- Acts as a signed-in user, the way PostgREST does for API requests.
create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end
$$;

-- Back to the SQL Editor's own role (no JWT): `reset role;` then this.
create function pg_temp.logout() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
$$;

-- Fixed ids used below:
--   org A  aaaaaaaa-0000-0000-0000-000000000000    org B  bbbbbbbb-0000-0000-0000-000000000000
--   admin A    10000000-0000-0000-0000-000000000001
--   seller 1   10000000-0000-0000-0000-000000000002
--   seller 2   10000000-0000-0000-0000-000000000003
--   magic      10000000-0000-0000-0000-000000000004  (confirms email on first login)
--   outsider   10000000-0000-0000-0000-000000000005  (never invited)
--   early      10000000-0000-0000-0000-000000000006  (signed up before being invited)
--   admin B    20000000-0000-0000-0000-000000000001

-- ─────────────────────────────── Fixtures (as SQL Editor) ───────────────────────────────

select pg_temp.logout();

insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'RLS Test A'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'RLS Test B');

insert into public.invitations (organization_id, email, role) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'admin-a@rls-test.invalid', 'admin'),
  ('aaaaaaaa-0000-0000-0000-000000000000', '  SELLER1@rls-test.invalid ', 'seller'),
  ('aaaaaaaa-0000-0000-0000-000000000000', 'seller2@rls-test.invalid', 'seller'),
  ('aaaaaaaa-0000-0000-0000-000000000000', 'magic@rls-test.invalid', 'seller'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'admin-b@rls-test.invalid', 'admin');

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
   'admin-a@rls-test.invalid', now(), '{}', '{"full_name":"Admin A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated',
   'Seller1@RLS-Test.invalid', now(), '{}', '{"full_name":"Seller Uno"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated',
   'seller2@rls-test.invalid', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated',
   'magic@rls-test.invalid', null, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated',
   'outsider@rls-test.invalid', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000006', 'authenticated', 'authenticated',
   'early@rls-test.invalid', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
   'admin-b@rls-test.invalid', now(), '{}', '{}', now(), now());

insert into public.org_settings (organization_id, settings) values
  ('aaaaaaaa-0000-0000-0000-000000000000',
   '{"company":{"name":"RLS Test A","ruc":"20123456789","address":"Av. Test 1","email":"a@test","phone":"1","web":"a.test","logo":""},
     "currency":"PEN","rateCard":{"pm":40,"design":45,"frontend":50,"backend":55,"mobile":55,"qa":35,"devops":60},
     "paymentPlan":[30,40,30],"defaultIncludeTax":true,"team":[{"id":"tm-1","name":"Secret","role":"x"}],"lastBackupAt":null}'),
  ('bbbbbbbb-0000-0000-0000-000000000000', '{"company":{"name":"RLS Test B"},"currency":"USD"}');

insert into public.customers (id, organization_id, company, created_by) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', '10000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000000', 'Cliente B', '20000000-0000-0000-0000-000000000001');

insert into public.deals (id, organization_id, company, project, value, stage, owner_id, services, segments, created_by) values
  ('d0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Deal seller 1', 1000, 'leads',
   '10000000-0000-0000-0000-000000000002', '[]', '[]', '10000000-0000-0000-0000-000000000002'),
  ('d0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Deal seller 2', 2000, 'leads',
   '10000000-0000-0000-0000-000000000003', '[]', '[]', '10000000-0000-0000-0000-000000000003'),
  ('d0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Deal admin', 3000, 'kickoff',
   '10000000-0000-0000-0000-000000000001', '[]', '[]', '10000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-000000000000', 'Cliente B', 'Deal org B', 4000, 'leads',
   '20000000-0000-0000-0000-000000000001', '[]', '[]', '20000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Deal seller 1 to lose', 5000, 'proposal',
   '10000000-0000-0000-0000-000000000002', '[{"label":"Web","kind":"web"}]', '["smb"]', '10000000-0000-0000-0000-000000000002');

insert into public.projects (id, organization_id, deal_id, company, name, value, created_by) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000003',
   'Cliente A', 'Proyecto A', 3000, '10000000-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000000', null,
   'Cliente B', 'Proyecto B', 4000, '20000000-0000-0000-0000-000000000001');

insert into public.project_billing (project_id, organization_id, milestones, created_by) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000',
   '[{"id":"m1","label":"Anticipo","pct":30,"amount":900,"dueAt":"2026-01-01","status":"paid"}]',
   '10000000-0000-0000-0000-000000000001');

insert into public.events (id, organization_id, title, start_at, created_by) values
  ('f0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'Evento del admin', now(),
   '10000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000000', 'Evento org B', now(),
   '20000000-0000-0000-0000-000000000001');

insert into public.lost_deals (id, organization_id, company, title, owner_id, loss_reason, created_by) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Perdido seller 1',
   '10000000-0000-0000-0000-000000000002', 'precio', '10000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'Cliente A', 'Perdido seller 2',
   '10000000-0000-0000-0000-000000000003', 'timing', '10000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000000', 'Cliente B', 'Perdido org B',
   '20000000-0000-0000-0000-000000000001', 'otro', '20000000-0000-0000-0000-000000000001');

-- ─────────────────────────────── 1. Sign-up trigger ───────────────────────────────

select pg_temp.ok(
  (select role = 'admin' and organization_id = 'aaaaaaaa-0000-0000-0000-000000000000' and full_name = 'Admin A'
   from public.profiles where id = '10000000-0000-0000-0000-000000000001'),
  'invited admin gets an admin profile in the inviting organization');
select pg_temp.ok(
  (select role = 'seller' and email = 'seller1@rls-test.invalid' and full_name = 'Seller Uno'
   from public.profiles where id = '10000000-0000-0000-0000-000000000002'),
  'invited seller gets a seller profile (email matched case-insensitively)');
select pg_temp.ok(
  (select accepted_by = '10000000-0000-0000-0000-000000000002' and accepted_at is not null
   from public.invitations where email = 'seller1@rls-test.invalid'),
  'the claimed invitation is marked accepted');
select pg_temp.ok(
  not exists (select 1 from public.profiles where id = '10000000-0000-0000-0000-000000000005'),
  'a user without invitation gets no profile');
select pg_temp.ok(
  not exists (select 1 from public.profiles where id = '10000000-0000-0000-0000-000000000004'),
  'an invited user with an unconfirmed email gets no profile yet');

update auth.users set email_confirmed_at = now() where id = '10000000-0000-0000-0000-000000000004';
select pg_temp.ok(
  exists (select 1 from public.profiles where id = '10000000-0000-0000-0000-000000000004'
          and role = 'seller' and organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'),
  'confirming the email later (magic link, first login) creates the profile');

-- ─────────────────────────────── 2. Outsider and anon see nothing ───────────────────────────────

select pg_temp.login('10000000-0000-0000-0000-000000000005');
select pg_temp.ok(
  (select count(*) from public.organizations) + (select count(*) from public.profiles)
  + (select count(*) from public.invitations) + (select count(*) from public.org_settings)
  + (select count(*) from public.org_settings_public) + (select count(*) from public.customers)
  + (select count(*) from public.deals) + (select count(*) from public.projects)
  + (select count(*) from public.project_billing) + (select count(*) from public.events)
  + (select count(*) from public.lost_deals) = 0,
  'outsider (not invited) reads nothing in any table');
select pg_temp.fails($$insert into public.customers (company) values ('Intruso')$$, '42501',
  'outsider cannot create customers');
select pg_temp.fails($$insert into public.deals (company) values ('Intruso')$$, '42501',
  'outsider cannot create deals');
select pg_temp.fails($$select public.lose_deal('d0000000-0000-0000-0000-000000000001')$$, 'P0002',
  'outsider cannot lose deals');

reset role;
set local role anon;
select pg_temp.fails($$select count(*) from public.deals$$, '42501', 'anon (not signed in) cannot read deals');
select pg_temp.fails($$select count(*) from public.org_settings_public$$, '42501', 'anon cannot read org_settings_public');
reset role;

-- ─────────────────────────────── 3. Seller 1 ───────────────────────────────

select pg_temp.login('10000000-0000-0000-0000-000000000002');

-- reads: pipeline, customers, agenda, projects, teammates — only of its organization
select pg_temp.ok(exists (select 1 from public.deals where owner_id = '10000000-0000-0000-0000-000000000003'),
  'seller reads the whole pipeline of its organization (deals of others too)');
select pg_temp.ok(not exists (select 1 from public.deals where organization_id <> 'aaaaaaaa-0000-0000-0000-000000000000'),
  'seller does not read deals of another organization');
select pg_temp.ok((select count(*) from public.customers) = 1, 'seller reads only its organization''s customers');
select pg_temp.ok((select count(*) from public.events) = 1, 'seller reads only its organization''s agenda');
select pg_temp.ok((select count(*) from public.projects) = 1, 'seller reads only its organization''s projects');
select pg_temp.ok((select count(*) from public.profiles) = 4, 'seller reads its teammates only');
select pg_temp.ok((select count(*) from public.organizations) = 1, 'seller reads only its organization');

-- org_settings: no direct access; the read-only view gives the safe subset
select pg_temp.ok((select count(*) from public.org_settings) = 0, 'seller cannot read org_settings');
select pg_temp.fails($$insert into public.org_settings (organization_id, settings) values ('aaaaaaaa-0000-0000-0000-000000000000', '{}')$$,
  '42501', 'seller cannot insert org_settings');
select pg_temp.affects($$update public.org_settings set settings = '{}'$$, 0, 'seller cannot update org_settings');
select pg_temp.affects($$delete from public.org_settings$$, 0, 'seller cannot delete org_settings');
select pg_temp.ok(
  (select company ->> 'ruc' = '20123456789' and currency = 'PEN' and (rate_card ->> 'devops')::int = 60
          and payment_plan = '[30,40,30]'::jsonb and default_include_tax
   from public.org_settings_public),
  'seller reads currency, rate card, IGV, payment plan and company details through org_settings_public');
select pg_temp.ok((select count(*) from public.org_settings_public) = 1, 'org_settings_public shows only the seller''s organization');
select pg_temp.ok(
  not exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'org_settings_public' and column_name in ('settings', 'team')),
  'org_settings_public does not expose the team or the raw settings');
select pg_temp.fails($$update public.org_settings_public set organization_id = organization_id$$, '42501',
  'seller cannot update through org_settings_public');
select pg_temp.fails($$delete from public.org_settings_public$$, '42501',
  'seller cannot delete through org_settings_public');

-- billing (milestones): invisible and read-only
select pg_temp.ok((select count(*) from public.project_billing) = 0, 'seller cannot read milestones (project_billing)');
select pg_temp.fails($$insert into public.project_billing (project_id) values ('c0000000-0000-0000-0000-000000000001')$$,
  '42501', 'seller cannot create billing');
select pg_temp.affects($$update public.project_billing set milestones = '[]'$$, 0, 'seller cannot edit billing');
select pg_temp.ok(
  not exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'projects' and column_name = 'milestones'),
  'projects has no milestones column to leak');

-- projects: read-only
select pg_temp.fails($$insert into public.projects (company) values ('X')$$, '42501', 'seller cannot create projects');
select pg_temp.affects($$update public.projects set progress = 99$$, 0, 'seller cannot edit projects');
select pg_temp.affects($$delete from public.projects$$, 0, 'seller cannot delete projects');

-- deals: create own, edit own only, no hand-over, no direct delete
select pg_temp.affects($$insert into public.deals (id, company, project) values ('d0000000-0000-0000-0000-000000000010', 'Cliente A', 'Nuevo')$$,
  1, 'seller creates a deal');
select pg_temp.ok(
  (select owner_id = '10000000-0000-0000-0000-000000000002' and created_by = '10000000-0000-0000-0000-000000000002'
          and organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'
   from public.deals where id = 'd0000000-0000-0000-0000-000000000010'),
  'a new deal defaults to the seller as owner, creator and organization');
select pg_temp.fails($$insert into public.deals (company, owner_id) values ('Cliente A', '10000000-0000-0000-0000-000000000003')$$,
  '42501', 'seller cannot create a deal owned by someone else');
select pg_temp.fails($$insert into public.deals (company, organization_id) values ('Cliente A', 'bbbbbbbb-0000-0000-0000-000000000000')$$,
  '42501', 'seller cannot create a deal in another organization');
select pg_temp.affects($$update public.deals set notes = 'editado' where id = 'd0000000-0000-0000-0000-000000000001'$$,
  1, 'seller edits its own deal');
select pg_temp.affects($$update public.deals set notes = 'hack' where id = 'd0000000-0000-0000-0000-000000000002'$$,
  0, 'seller cannot edit a deal owned by another seller');
select pg_temp.affects($$update public.deals set notes = 'hack' where id = 'd0000000-0000-0000-0000-000000000003'$$,
  0, 'seller cannot edit a deal owned by the admin');
select pg_temp.fails($$update public.deals set owner_id = '10000000-0000-0000-0000-000000000003' where id = 'd0000000-0000-0000-0000-000000000001'$$,
  '42501', 'seller cannot hand its deal over to someone else');
select pg_temp.affects($$delete from public.deals where id = 'd0000000-0000-0000-0000-000000000001'$$,
  0, 'seller cannot delete deals directly');

-- lose_deal(): only own deals
select pg_temp.ok(
  public.lose_deal('d0000000-0000-0000-0000-000000000005', 'Eligió otra agencia') is not null,
  'seller loses its own deal with lose_deal()');
select pg_temp.ok(not exists (select 1 from public.deals where id = 'd0000000-0000-0000-0000-000000000005'),
  'the lost deal leaves the pipeline');
select pg_temp.ok(
  (select owner_id = '10000000-0000-0000-0000-000000000002' and loss_reason = 'Eligió otra agencia' and outcome = 'lost'
          and reached = 2 and segment = 'smb' and service ->> 'kind' = 'web' and value = 5000
   from public.lost_deals where deal_id = 'd0000000-0000-0000-0000-000000000005'),
  'lose_deal() records the lost deal with its owner, reason, stage reached, segment, service and value');
select pg_temp.fails($$select public.lose_deal('d0000000-0000-0000-0000-000000000002')$$, 'P0002',
  'seller cannot lose a deal owned by another seller');
select pg_temp.fails($$select public.lose_deal('d0000000-0000-0000-0000-000000000004')$$, 'P0002',
  'seller cannot lose a deal of another organization');

-- lost_deals: only own, no direct writes
select pg_temp.ok(
  (select count(*) from public.lost_deals) = 2
  and not exists (select 1 from public.lost_deals where owner_id <> '10000000-0000-0000-0000-000000000002'),
  'seller reads only its own lost deals');
select pg_temp.fails($$insert into public.lost_deals (company, owner_id) values ('X', '10000000-0000-0000-0000-000000000002')$$,
  '42501', 'seller cannot insert lost deals directly');
select pg_temp.affects($$update public.lost_deals set loss_reason = 'x'$$, 0, 'seller cannot edit lost deals');
select pg_temp.affects($$delete from public.lost_deals$$, 0, 'seller cannot delete lost deals');

-- customers: create and edit, never delete
select pg_temp.affects($$insert into public.customers (id, company, created_by) values ('e0000000-0000-0000-0000-000000000010', 'Cliente Nuevo', '10000000-0000-0000-0000-000000000001')$$,
  1, 'seller creates a customer');
select pg_temp.ok(
  (select created_by = '10000000-0000-0000-0000-000000000002' from public.customers where id = 'e0000000-0000-0000-0000-000000000010'),
  'created_by cannot be forged (it is always the caller)');
select pg_temp.affects($$update public.customers set city = 'Lima' where id = 'e0000000-0000-0000-0000-000000000001'$$,
  1, 'seller edits a customer created by the admin');
select pg_temp.affects($$delete from public.customers where id = 'e0000000-0000-0000-0000-000000000001'$$,
  0, 'seller cannot delete customers');
select pg_temp.affects($$delete from public.customers where id = 'e0000000-0000-0000-0000-000000000010'$$,
  0, 'seller cannot delete even the customers it created');

-- events: create; edit and delete only own
select pg_temp.affects($$insert into public.events (id, title, start_at) values ('f0000000-0000-0000-0000-000000000010', 'Demo seller', now())$$,
  1, 'seller creates an event');
select pg_temp.affects($$update public.events set minutes = 45 where id = 'f0000000-0000-0000-0000-000000000010'$$,
  1, 'seller edits its own event');
select pg_temp.affects($$update public.events set minutes = 90 where id = 'f0000000-0000-0000-0000-000000000001'$$,
  0, 'seller cannot edit an event created by someone else');
select pg_temp.affects($$delete from public.events where id = 'f0000000-0000-0000-0000-000000000001'$$,
  0, 'seller cannot delete an event created by someone else');
select pg_temp.affects($$delete from public.events where id = 'f0000000-0000-0000-0000-000000000010'$$,
  1, 'seller deletes its own event');

-- invitations and profiles
select pg_temp.ok((select count(*) from public.invitations) = 0, 'seller cannot read invitations');
select pg_temp.fails($$insert into public.invitations (email) values ('nuevo@rls-test.invalid')$$, '42501',
  'seller cannot invite people');
select pg_temp.affects($$update public.profiles set full_name = 'Seller 1 renombrado' where id = '10000000-0000-0000-0000-000000000002'$$,
  1, 'seller edits its own name');
select pg_temp.fails($$update public.profiles set role = 'admin' where id = '10000000-0000-0000-0000-000000000002'$$, '42501',
  'seller cannot promote itself to admin');
select pg_temp.fails($$update public.profiles set id = '10000000-0000-0000-0000-000000000005' where id = '10000000-0000-0000-0000-000000000002'$$,
  '42501', 'seller cannot hand its profile (access) to an uninvited user');
select pg_temp.fails($$update public.profiles set email = 'admin-a@rls-test.invalid' where id = '10000000-0000-0000-0000-000000000002'$$,
  '42501', 'seller cannot change its profile email');
select pg_temp.fails($$insert into public.customers (id, company) values ('e0000000-0000-0000-0000-000000000002', 'Z') on conflict (id) do update set city = 'pwn'$$,
  '42501', 'seller cannot upsert over a customer of another organization');
select pg_temp.fails($$truncate public.deals$$, '42501', 'seller cannot TRUNCATE (it would bypass RLS)');
select pg_temp.fails($$update public.deals set project_id = 'c0000000-0000-0000-0000-000000000002' where id = 'd0000000-0000-0000-0000-000000000001'$$,
  '23503', 'seller cannot link its deal to a project of another organization');
select pg_temp.affects($$update public.profiles set full_name = 'hack' where id = '10000000-0000-0000-0000-000000000003'$$,
  0, 'seller cannot edit other members');
select pg_temp.affects($$delete from public.profiles where id = '10000000-0000-0000-0000-000000000003'$$,
  0, 'seller cannot remove members');

-- ─────────────────────────────── 4. Admin A ───────────────────────────────

reset role;
select pg_temp.login('10000000-0000-0000-0000-000000000001');

select pg_temp.ok((select count(*) from public.lost_deals) = 3, 'admin reads every lost deal of its organization');
select pg_temp.ok((select count(*) from public.project_billing) = 1, 'admin reads milestones');
select pg_temp.ok((select (settings -> 'team' -> 0 ->> 'name') = 'Secret' from public.org_settings), 'admin reads org_settings');
select pg_temp.ok(not exists (select 1 from public.deals where organization_id = 'bbbbbbbb-0000-0000-0000-000000000000'),
  'admin does not read another organization');

select pg_temp.affects($$update public.org_settings set settings = jsonb_set(settings, '{currency}', '"USD"')$$, 1,
  'admin updates org_settings');
select pg_temp.affects($$update public.project_billing set milestones = '[]'$$, 1, 'admin updates billing');
select pg_temp.affects($$update public.projects set progress = 50$$, 1, 'admin updates projects');
select pg_temp.affects($$update public.deals set notes = 'admin' where id = 'd0000000-0000-0000-0000-000000000002'$$, 1,
  'admin edits any deal of its organization');
select pg_temp.affects($$update public.deals set organization_id = 'bbbbbbbb-0000-0000-0000-000000000000' where id = 'd0000000-0000-0000-0000-000000000002'$$, 1,
  'admin update that tries to move a deal to another organization …');
select pg_temp.ok(
  (select organization_id = 'aaaaaaaa-0000-0000-0000-000000000000' from public.deals where id = 'd0000000-0000-0000-0000-000000000002'),
  '… leaves organization_id unchanged (it is immutable)');
select pg_temp.fails($$insert into public.deals (company, organization_id, owner_id) values ('X', 'bbbbbbbb-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001')$$,
  '42501', 'admin cannot write into another organization');
select pg_temp.affects($$update public.deals set notes = 'hack' where id = 'd0000000-0000-0000-0000-000000000004'$$, 0,
  'admin cannot edit deals of another organization');
select pg_temp.ok(public.lose_deal('d0000000-0000-0000-0000-000000000002', 'Sin presupuesto') is not null,
  'admin loses a deal owned by a seller');
select pg_temp.affects($$delete from public.customers where id = 'e0000000-0000-0000-0000-000000000010'$$, 1,
  'admin deletes customers');
select pg_temp.affects($$delete from public.events where id = 'f0000000-0000-0000-0000-000000000001'$$, 1,
  'admin deletes events');
select pg_temp.affects($$delete from public.lost_deals where id = 'a1000000-0000-0000-0000-000000000002'$$, 1,
  'admin deletes lost deals');
select pg_temp.affects($$update public.profiles set role = 'admin' where id = '10000000-0000-0000-0000-000000000003'$$, 1,
  'admin promotes a seller');
select pg_temp.affects($$update public.profiles set role = 'seller' where id = '10000000-0000-0000-0000-000000000003'$$, 1,
  'admin demotes an admin while another admin remains');
select pg_temp.fails($$update public.profiles set role = 'seller' where id = '10000000-0000-0000-0000-000000000001'$$, '23514',
  'the last admin of an organization cannot be demoted');

-- inviting someone who already has a confirmed account gives them access right away
select pg_temp.affects($$insert into public.invitations (email, role) values ('Early@RLS-Test.invalid', 'seller')$$, 1,
  'admin invites a user that signed up earlier');
select pg_temp.ok(
  exists (select 1 from public.profiles where id = '10000000-0000-0000-0000-000000000006' and role = 'seller'),
  'that user gets a profile as soon as it is invited');

-- ─────────────────────────────── 5. Admin B is isolated ───────────────────────────────

reset role;
select pg_temp.login('20000000-0000-0000-0000-000000000001');

select pg_temp.ok((select count(*) from public.org_settings) = 1
                  and (select settings ->> 'currency' from public.org_settings) = 'USD'
                  and (select organization_id from public.org_settings) = 'bbbbbbbb-0000-0000-0000-000000000000',
  'admin B reads only org B settings');
select pg_temp.ok(not exists (select 1 from public.profiles where organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'),
  'admin B cannot see org A members');
select pg_temp.affects($$update public.org_settings set settings = '{}' where organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'$$, 0,
  'admin B cannot change org A settings');
select pg_temp.affects($$delete from public.invitations where organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'$$, 0,
  'admin B cannot touch org A invitations');
select pg_temp.fails($$select public.lose_deal('d0000000-0000-0000-0000-000000000001')$$, 'P0002',
  'admin B cannot lose org A deals');

-- ─────────────────────────────── 6. Final state (as SQL Editor) ───────────────────────────────

reset role;
select pg_temp.logout();

select pg_temp.ok(
  (select settings ->> 'currency' = 'USD' and settings -> 'team' -> 0 ->> 'name' = 'Secret'
   from public.org_settings where organization_id = 'aaaaaaaa-0000-0000-0000-000000000000'),
  'org A settings only reflect the admin''s change');
select pg_temp.ok(
  (select notes = 'editado' and owner_id = '10000000-0000-0000-0000-000000000002'
   from public.deals where id = 'd0000000-0000-0000-0000-000000000001'),
  'seller 1''s deal only reflects seller 1''s own edit');
select pg_temp.ok(
  exists (select 1 from public.customers where id = 'e0000000-0000-0000-0000-000000000001' and city = 'Lima'),
  'the customer the seller tried to delete still exists');
select pg_temp.ok(
  (select role = 'seller' from public.profiles where id = '10000000-0000-0000-0000-000000000002'),
  'seller 1 is still a seller');

rollback;

select 'ALL RLS CHECKS PASSED — nothing was saved (rolled back)' as result;
