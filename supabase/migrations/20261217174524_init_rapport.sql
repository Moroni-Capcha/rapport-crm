-- ============================================================================
-- Rapport CRM — initial multi-user schema for Supabase
--
-- * Every business table is scoped by organization_id and carries
--   created_at, updated_at and created_by (maintained by triggers).
--   `organizations` is the scope itself: its `id` plays that role.
-- * Users only get access through an invitation: when an auth user with a
--   confirmed email matches a pending invitation, a profile is created in that
--   organization with that role. Without a profile, every policy denies.
-- * Roles: 'admin' can do everything inside its organization; 'seller' has the
--   reduced rights described next to each table's policies.
--
-- Run it once in the Supabase SQL Editor (see docs/SUPABASE.md).
-- ============================================================================

begin;

-- ─────────────────────────────── Schema & types ───────────────────────────────

-- Helpers live in a schema that PostgREST does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.app_role as enum ('admin', 'seller');

-- ─────────────────────────────── Tables ───────────────────────────────

create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null default auth.uid()
);

create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null default '',
  full_name       text not null default '',
  role            public.app_role not null default 'seller',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  -- target of composite FKs that keep owners inside the same organization
  unique (id, organization_id)
);

create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
  role            public.app_role not null default 'seller',
  accepted_at     timestamptz,
  accepted_by     uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  unique (organization_id, email)
);

create table public.org_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  -- Same shape as `Settings` in src/types.ts: company, currency, rateCard,
  -- paymentPlan, defaultIncludeTax, team, lastBackupAt…
  settings        jsonb not null default '{}'::jsonb
                  check (jsonb_typeof(settings) = 'object'
                         and coalesce(settings ->> 'currency', 'PEN') in ('PEN', 'USD')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid()
);

create table public.customers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company         text not null check (length(btrim(company)) > 0),
  industry        text not null default '',
  city            text not null default '',
  website         text not null default '',
  since           integer,
  segment         text not null default 'smb' check (segment in ('enterprise', 'smb', 'ios', 'ecommerce', 'web')),
  contact         jsonb check (contact is null or jsonb_typeof(contact) = 'object'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  unique (id, organization_id)
);
create unique index customers_org_company_key on public.customers (organization_id, lower(company));

create table public.deals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company         text not null check (length(btrim(company)) > 0),
  project         text not null default '',
  contact         jsonb not null default '{}'::jsonb check (jsonb_typeof(contact) = 'object'),
  value           numeric(14, 2) not null default 0 check (value >= 0),
  probability     integer not null default 10 check (probability between 0 and 100),
  services        jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),
  segments        jsonb not null default '[]'::jsonb check (jsonb_typeof(segments) = 'array'),
  stage           text not null default 'leads' check (stage in ('leads', 'discovery', 'proposal', 'negotiation', 'kickoff')),
  priority        text not null default 'media' check (priority in ('alta', 'media', 'baja')),
  owner_id        uuid not null default auth.uid(),
  source          text not null default '',
  next_step       text,
  notes           text not null default '',
  activities      jsonb not null default '[]'::jsonb check (jsonb_typeof(activities) = 'array'),
  quote           jsonb check (quote is null or jsonb_typeof(quote) = 'object'),
  project_id      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  unique (id, organization_id),
  -- the owner must be a member of the same organization
  foreign key (owner_id, organization_id) references public.profiles (id, organization_id)
);

create table public.projects (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  deal_id         uuid,
  company         text not null check (length(btrim(company)) > 0),
  name            text not null default '',
  services        jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array'),
  value           numeric(14, 2) not null default 0 check (value >= 0),
  phase           text not null default 'discovery' check (phase in ('discovery', 'design', 'development', 'qa', 'launch')),
  progress        integer not null default 0 check (progress between 0 and 100),
  health          text not null default 'on-track' check (health in ('on-track', 'at-risk', 'delayed')),
  start_at        date,
  due_at          date,
  lead            text not null default '',
  team            jsonb not null default '[]'::jsonb check (jsonb_typeof(team) = 'array'),
  hours_used      numeric(10, 2) not null default 0 check (hours_used >= 0),
  hours_budget    numeric(10, 2) not null default 0 check (hours_budget >= 0),
  sprint          integer not null default 0 check (sprint >= 0),
  is_new          boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  unique (id, organization_id),
  foreign key (deal_id, organization_id) references public.deals (id, organization_id) on delete set null (deal_id)
);

alter table public.deals
  add foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id);

-- Billing amounts (milestones) are kept apart so sellers can read projects
-- without ever reading invoices: RLS filters rows, not columns.
create table public.project_billing (
  project_id      uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  milestones      jsonb not null default '[]'::jsonb check (jsonb_typeof(milestones) = 'array'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);

create table public.events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title           text not null check (length(btrim(title)) > 0),
  type            text not null default 'internal' check (type in ('discovery', 'demo', 'proposal', 'kickoff', 'followup', 'internal')),
  company         text,
  deal_id         uuid,
  project_id      uuid,
  start_at        timestamptz not null,
  minutes         integer not null default 30 check (minutes > 0),
  attendees       jsonb not null default '[]'::jsonb check (jsonb_typeof(attendees) = 'array'),
  location        text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  foreign key (deal_id, organization_id) references public.deals (id, organization_id) on delete set null (deal_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id)
);

-- Closed deals (`ClosedDeal` in src/types.ts). Losing a deal moves it here.
create table public.lost_deals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  deal_id         uuid, -- id of the deal that was closed (the deal row is gone)
  company         text not null,
  title           text not null default '',
  value           numeric(14, 2) not null default 0 check (value >= 0),
  source          text not null default '',
  segment         text check (segment in ('enterprise', 'smb', 'ios', 'ecommerce', 'web')),
  service         jsonb check (service is null or jsonb_typeof(service) = 'object'),
  outcome         text not null default 'lost' check (outcome in ('won', 'lost')),
  loss_reason     text,
  reached         integer not null default 0 check (reached between 0 and 4),
  closed_at       timestamptz not null default now(),
  cycle_days      integer not null default 0 check (cycle_days >= 0),
  owner_id        uuid not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  foreign key (owner_id, organization_id) references public.profiles (id, organization_id)
);

create index profiles_org_idx    on public.profiles (organization_id);
create index invitations_email_idx on public.invitations (email) where accepted_at is null;
create index deals_org_idx       on public.deals (organization_id);
create index deals_owner_idx     on public.deals (owner_id);
create index projects_org_idx    on public.projects (organization_id);
create index billing_org_idx     on public.project_billing (organization_id);
create index events_org_idx      on public.events (organization_id, start_at);
create index lost_deals_org_idx  on public.lost_deals (organization_id, owner_id);

-- ─────────────────────────────── Helper functions ───────────────────────────────

-- Organization of the signed-in user (null when the user has no profile).
-- SECURITY DEFINER so policies on `profiles` do not recurse into themselves.
create function private.org_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.organization_id from public.profiles p where p.id = auth.uid()
$$;

create function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'admin' from public.profiles p where p.id = auth.uid()), false)
$$;

revoke all on function private.org_id(), private.is_admin() from public;
grant execute on function private.org_id(), private.is_admin() to authenticated;

-- ─────────────────────────────── Audit & scope triggers ───────────────────────────────

-- created_at / created_by are set once and never change; updated_at follows writes.
-- created_by is forced to the caller; only trusted SQL (no JWT, e.g. SQL Editor,
-- auth hooks) may supply it explicitly.
create function private.tg_audit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
  end if;
  return new;
end
$$;

-- organization_id defaults to the caller's organization and is immutable.
create function private.tg_org_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.organization_id := coalesce(new.organization_id, private.org_id());
  else
    new.organization_id := old.organization_id;
  end if;
  return new;
end
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['organizations', 'profiles', 'invitations', 'org_settings', 'customers',
                             'deals', 'projects', 'project_billing', 'events', 'lost_deals']
  loop
    execute format('create trigger audit before insert or update on public.%I
                    for each row execute function private.tg_audit()', tbl);
    if tbl <> 'organizations' then
      execute format('create trigger org_scope before insert or update on public.%I
                      for each row execute function private.tg_org_scope()', tbl);
    end if;
  end loop;
end
$$;

-- Invitation emails are stored normalized (lower case, trimmed).
create function private.tg_normalize_invitation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end
$$;

create trigger normalize_email before insert or update of email on public.invitations
  for each row execute function private.tg_normalize_invitation();

-- Only admins may change a role (trusted SQL without a JWT, e.g. the SQL Editor,
-- is not restricted), and an organization never loses its last admin — unless
-- the organization itself is being deleted.
create function private.tg_guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.role is distinct from old.role
     and auth.uid() is not null and not private.is_admin() then
    raise exception 'only an admin can change roles' using errcode = '42501';
  end if;

  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and exists (select 1 from public.organizations o where o.id = old.organization_id)
     and not exists (select 1 from public.profiles p
                     where p.organization_id = old.organization_id
                       and p.role = 'admin' and p.id <> old.id) then
    raise exception 'an organization needs at least one admin' using errcode = '23514';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end
$$;

create trigger guard_profile before update or delete on public.profiles
  for each row execute function private.tg_guard_profile();

-- ─────────────────────────────── Invitations → profiles ───────────────────────────────

-- Creates the profile for a confirmed user that has a pending invitation.
-- No invitation → no profile → no access to anything.
create function private.claim_invitation(p_user_id uuid, p_email text, p_meta jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations%rowtype;
begin
  if p_email is null or exists (select 1 from public.profiles where id = p_user_id) then
    return;
  end if;

  select * into inv
  from public.invitations
  where email = lower(btrim(p_email)) and accepted_at is null
  order by created_at
  limit 1
  for update;

  if not found then
    return;
  end if;

  insert into public.profiles (id, organization_id, email, full_name, role, created_by)
  values (p_user_id, inv.organization_id, lower(btrim(p_email)),
          coalesce(nullif(btrim(p_meta ->> 'full_name'), ''), split_part(p_email, '@', 1)),
          inv.role, inv.created_by);

  update public.invitations
  set accepted_at = now(), accepted_by = p_user_id
  where id = inv.id;
end
$$;

revoke all on function private.claim_invitation(uuid, text, jsonb) from public;

-- Fires on sign-up and again when the email gets confirmed later
-- (magic link / email confirmation happens on the first login).
-- Unconfirmed emails are ignored, so nobody can claim an invitation for an
-- address they do not own.
create function private.tg_auth_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email_confirmed_at is not null then
    perform private.claim_invitation(new.id, new.email, new.raw_user_meta_data);
  end if;
  return new;
end
$$;

create trigger on_auth_user_confirmed
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.tg_auth_user_confirmed();

-- An invitation created for someone who already has a confirmed account
-- (signed up before being invited) is claimed right away.
create function private.tg_invitation_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u record;
begin
  select id, email, raw_user_meta_data into u
  from auth.users
  where lower(email) = new.email and email_confirmed_at is not null
  limit 1;

  if found then
    perform private.claim_invitation(u.id, u.email, u.raw_user_meta_data);
  end if;
  return null;
end
$$;

create trigger claim_existing_user after insert on public.invitations
  for each row execute function private.tg_invitation_created();

-- ─────────────────────────────── Row Level Security ───────────────────────────────

alter table public.organizations   enable row level security;
alter table public.profiles        enable row level security;
alter table public.invitations     enable row level security;
alter table public.org_settings    enable row level security;
alter table public.customers       enable row level security;
alter table public.deals           enable row level security;
alter table public.projects        enable row level security;
alter table public.project_billing enable row level security;
alter table public.events          enable row level security;
alter table public.lost_deals      enable row level security;

-- organizations: members read their own; admins rename it. Creation happens in SQL (seed).
create policy "members read their organization" on public.organizations
  for select to authenticated using (id = (select private.org_id()));
create policy "admins update their organization" on public.organizations
  for update to authenticated
  using (id = (select private.org_id()) and (select private.is_admin()))
  with check (id = (select private.org_id()));

-- profiles: members see their teammates; each user edits their own name;
-- admins manage members (role changes are guarded by tg_guard_profile).
create policy "members read teammates" on public.profiles
  for select to authenticated using (organization_id = (select private.org_id()));
create policy "users update themselves, admins update members" on public.profiles
  for update to authenticated
  using (organization_id = (select private.org_id()) and (id = (select auth.uid()) or (select private.is_admin())))
  with check (organization_id = (select private.org_id()));
create policy "admins remove members" on public.profiles
  for delete to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()));

-- invitations: admins only.
create policy "admins manage invitations" on public.invitations
  for all to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()))
  with check (organization_id = (select private.org_id()) and (select private.is_admin()));

-- org_settings: admins only. Sellers read the safe subset through org_settings_public.
create policy "admins manage settings" on public.org_settings
  for all to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()))
  with check (organization_id = (select private.org_id()) and (select private.is_admin()));

-- customers: members read, create and edit; only admins delete.
create policy "members read customers" on public.customers
  for select to authenticated using (organization_id = (select private.org_id()));
create policy "members create customers" on public.customers
  for insert to authenticated with check (organization_id = (select private.org_id()));
create policy "members edit customers" on public.customers
  for update to authenticated
  using (organization_id = (select private.org_id()))
  with check (organization_id = (select private.org_id()));
create policy "admins delete customers" on public.customers
  for delete to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()));

-- deals: members read the pipeline; sellers create and edit only deals they own
-- (and cannot hand them to someone else); only admins delete. Sellers lose their
-- own deals through public.lose_deal().
create policy "members read deals" on public.deals
  for select to authenticated using (organization_id = (select private.org_id()));
create policy "admins or owners create deals" on public.deals
  for insert to authenticated
  with check (organization_id = (select private.org_id())
              and ((select private.is_admin()) or owner_id = (select auth.uid())));
create policy "admins or owners edit deals" on public.deals
  for update to authenticated
  using (organization_id = (select private.org_id())
         and ((select private.is_admin()) or owner_id = (select auth.uid())))
  with check (organization_id = (select private.org_id())
              and ((select private.is_admin()) or owner_id = (select auth.uid())));
create policy "admins delete deals" on public.deals
  for delete to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()));

-- projects: members read; admins write. Billing lives in project_billing.
create policy "members read projects" on public.projects
  for select to authenticated using (organization_id = (select private.org_id()));
create policy "admins manage projects" on public.projects
  for all to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()))
  with check (organization_id = (select private.org_id()) and (select private.is_admin()));

-- project_billing (milestones, invoices): admins only.
create policy "admins manage billing" on public.project_billing
  for all to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()))
  with check (organization_id = (select private.org_id()) and (select private.is_admin()));

-- events (agenda): members read and create; sellers edit and delete only the
-- events they created; admins everything.
create policy "members read events" on public.events
  for select to authenticated using (organization_id = (select private.org_id()));
create policy "members create events" on public.events
  for insert to authenticated with check (organization_id = (select private.org_id()));
create policy "admins or creators edit events" on public.events
  for update to authenticated
  using (organization_id = (select private.org_id())
         and ((select private.is_admin()) or created_by = (select auth.uid())))
  with check (organization_id = (select private.org_id()));
create policy "admins or creators delete events" on public.events
  for delete to authenticated
  using (organization_id = (select private.org_id())
         and ((select private.is_admin()) or created_by = (select auth.uid())));

-- lost_deals: admins everything; sellers read only their own (written via lose_deal()).
create policy "admins read all, sellers their own lost deals" on public.lost_deals
  for select to authenticated
  using (organization_id = (select private.org_id())
         and ((select private.is_admin()) or owner_id = (select auth.uid())));
create policy "admins write lost deals" on public.lost_deals
  for insert to authenticated
  with check (organization_id = (select private.org_id()) and (select private.is_admin()));
create policy "admins edit lost deals" on public.lost_deals
  for update to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()))
  with check (organization_id = (select private.org_id()));
create policy "admins delete lost deals" on public.lost_deals
  for delete to authenticated
  using (organization_id = (select private.org_id()) and (select private.is_admin()));

-- ─────────────────────────────── Seller-safe settings view ───────────────────────────────

-- What the quote builder and the printed proposal need: currency, rate card,
-- IGV default, payment plan and company details. No team, no backups.
-- Runs with the owner's rights (bypasses org_settings RLS) and is filtered to
-- the caller's organization; it is read-only for API roles.
create view public.org_settings_public
with (security_barrier = true)
as
select
  s.organization_id,
  s.settings -> 'company'                                          as company,
  s.settings ->> 'currency'                                        as currency,
  s.settings -> 'rateCard'                                         as rate_card,
  s.settings -> 'paymentPlan'                                      as payment_plan,
  coalesce((s.settings ->> 'defaultIncludeTax')::boolean, false)   as default_include_tax
from public.org_settings s
where s.organization_id = (select private.org_id());

-- ─────────────────────────────── lose_deal() ───────────────────────────────

-- Moves a deal to lost_deals in one step. Admins can lose any deal of their
-- organization; sellers only the deals they own. Returns the lost_deals id.
create function public.lose_deal(p_deal_id uuid, p_loss_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d       public.deals%rowtype;
  lost_id uuid;
begin
  select * into d from public.deals where id = p_deal_id for update;

  if not found
     or d.organization_id is distinct from private.org_id()
     or not (private.is_admin() or d.owner_id = auth.uid()) then
    raise exception 'deal not found' using errcode = 'P0002';
  end if;

  insert into public.lost_deals (organization_id, deal_id, company, title, value, source, segment,
                                 service, outcome, loss_reason, reached, closed_at, cycle_days, owner_id)
  values (d.organization_id, d.id, d.company, d.project, d.value, d.source,
          d.segments ->> 0,
          case when jsonb_typeof(d.services -> 0) = 'object' then d.services -> 0 end,
          'lost', nullif(btrim(p_loss_reason), ''),
          array_position(array['leads', 'discovery', 'proposal', 'negotiation', 'kickoff'], d.stage) - 1,
          now(), greatest(0, extract(day from now() - d.created_at)::integer), d.owner_id)
  returning id into lost_id;

  delete from public.deals where id = d.id;
  return lost_id;
end
$$;

-- ─────────────────────────────── Grants ───────────────────────────────

-- Nothing is readable without signing in.
revoke all on all tables in schema public from anon;
revoke all on function public.lose_deal(uuid, text) from public, anon;
grant execute on function public.lose_deal(uuid, text) to authenticated;

-- Supabase's default privileges also give TRUNCATE / REFERENCES / TRIGGER, which
-- RLS does not govern; signed-in users never need them.
revoke truncate, references, trigger on all tables in schema public from authenticated;

grant select, insert, update, delete on
  public.organizations, public.invitations, public.org_settings, public.customers,
  public.deals, public.projects, public.project_billing, public.events, public.lost_deals
  to authenticated;

-- profiles: rows are created by the invitation trigger only. Users may change
-- just the name and (admins, see tg_guard_profile) the role — never the id,
-- which would hand their access to another auth user, nor the email.
revoke insert, update on public.profiles from authenticated;
grant select, delete on public.profiles to authenticated;
grant update (full_name, role) on public.profiles to authenticated;

-- The view is read-only for API roles.
revoke all on public.org_settings_public from anon, authenticated;
grant select on public.org_settings_public to authenticated;

commit;
