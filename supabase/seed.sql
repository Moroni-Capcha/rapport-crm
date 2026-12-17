-- ============================================================================
-- Rapport CRM — seed: organization "DigiHME" + admin invitation
--
-- 1. Replace TU_EMAIL_AQUI below with your email (the one you will sign in with).
-- 2. Run it in the Supabase SQL Editor after the migration.
-- Safe to run more than once: it reuses the organization and the invitation.
-- If you already have a confirmed account with that email, you become admin
-- immediately; otherwise it happens when you sign up and confirm your email.
-- ============================================================================

do $$
declare
  admin_email text := 'TU_EMAIL_AQUI';   -- ← your email
  org_name    text := 'DigiHME';
  org         uuid;
begin
  admin_email := lower(btrim(admin_email));
  if admin_email = 'tu_email_aqui' or position('@' in admin_email) < 2 then
    raise exception 'Edit seed.sql: set admin_email to your real email before running it';
  end if;

  select id into org from public.organizations where name = org_name order by created_at limit 1;
  if org is null then
    insert into public.organizations (name) values (org_name) returning id into org;
  end if;

  -- Same shape and defaults as defaultSettings() in src/store/AppStore.tsx.
  -- Team members are now the organization's profiles, so `team` starts empty.
  insert into public.org_settings (organization_id, settings)
  values (org, jsonb_build_object(
    'company', jsonb_build_object('name', org_name, 'ruc', '', 'address', '', 'email', '', 'phone', '', 'web', '', 'logo', ''),
    'currency', 'PEN',
    'rateCard', jsonb_build_object('pm', 40, 'design', 45, 'frontend', 50, 'backend', 55, 'mobile', 55, 'qa', 35, 'devops', 60),
    'paymentPlan', jsonb_build_array(30, 40, 30),
    'defaultIncludeTax', false,
    'team', jsonb_build_array(),
    'lastBackupAt', null
  ))
  on conflict (organization_id) do nothing;

  insert into public.invitations (organization_id, email, role)
  values (org, admin_email, 'admin')
  on conflict (organization_id, email) do nothing;

  raise notice 'Organization % (%) ready; admin invitation for %', org_name, org, admin_email;
end
$$;

-- Check: one row with your email, role admin. accepted_at stays empty until you sign in.
select o.name as organization, i.email, i.role, i.accepted_at
from public.invitations i
join public.organizations o on o.id = i.organization_id
where o.name = 'DigiHME';
