-- LawMargin Phase 1 schema: multi-tenant orgs, Clio sync, compensation.
-- Money: numeric(18,2). Clio IDs: bigint. LawMargin PKs: uuid.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tenancy & auth
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  timezone text not null default 'America/New_York',
  currency char(3) not null default 'USD',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.attorneys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  display_name text not null,
  clio_user_id uuid, -- FK added after clio_users
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'billing_manager', 'attorney', 'viewer')),
  attorney_id uuid references public.attorneys (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create or replace function public.current_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid();
$$;

create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org_id and user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(org_id uuid, roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = org_id
      and user_id = auth.uid()
      and role = any (roles)
  );
$$;

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger organization_members_updated_at
  before update on public.organization_members
  for each row execute function public.set_updated_at();

create trigger attorneys_updated_at
  before update on public.attorneys
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Clio connections & credential refs (tokens never exposed to client)
-- ---------------------------------------------------------------------------

create table public.clio_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_account_id bigint,
  clio_account_name text,
  region text not null default 'us',
  status text not null default 'connected'
    check (status in ('connected', 'needs_reauth', 'revoked', 'error')),
  scopes_granted text[],
  connected_by_user_id uuid references public.profiles (id),
  token_expires_at timestamptz,
  last_successful_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.clio_credential_refs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null unique references public.clio_connections (id) on delete cascade,
  provider text not null default 'app_encrypted',
  secret_ref text not null, -- opaque encrypted blob or vault id
  key_version int not null default 1,
  updated_at timestamptz not null default now()
);

create trigger clio_connections_updated_at
  before update on public.clio_connections
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Sync state
-- ---------------------------------------------------------------------------

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  trigger text not null default 'manual'
    check (trigger in ('manual', 'scheduled', 'webhook')),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'partial')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error_summary text,
  stats jsonb not null default '{}'::jsonb
);

create table public.sync_cursors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  resource text not null,
  updated_since timestamptz,
  last_page_token text,
  unique (clio_connection_id, resource)
);

-- ---------------------------------------------------------------------------
-- Normalized Clio entities
-- ---------------------------------------------------------------------------

create table public.clio_users (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  clio_id bigint not null,
  etag text,
  name text,
  email text,
  enabled boolean,
  subscription_type text,
  roles text[],
  raw jsonb,
  synced_at timestamptz not null default now(),
  unique (clio_connection_id, clio_id)
);

alter table public.attorneys
  add constraint attorneys_clio_user_id_fkey
  foreign key (clio_user_id) references public.clio_users (id) on delete set null;

create table public.clio_matters (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  clio_id bigint not null,
  etag text,
  display_number text,
  description text,
  status text,
  billing_method text,
  billable boolean,
  open_date date,
  close_date date,
  originating_clio_user_id uuid references public.clio_users (id) on delete set null,
  responsible_clio_user_id uuid references public.clio_users (id) on delete set null,
  clio_attorney_allocation jsonb,
  clio_user_allocations jsonb,
  raw jsonb,
  synced_at timestamptz not null default now(),
  unique (clio_connection_id, clio_id)
);

create table public.clio_bills (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  clio_id bigint not null,
  etag text,
  number text,
  issued_at timestamptz,
  due_at timestamptz,
  paid_at timestamptz,
  state text,
  kind text,
  bill_type text,
  total numeric(18,2),
  sub_total numeric(18,2),
  services_sub_total numeric(18,2),
  paid numeric(18,2),
  balance numeric(18,2),
  pending numeric(18,2),
  due numeric(18,2),
  credits_issued numeric(18,2),
  total_tax numeric(18,2),
  primary_matter_id uuid references public.clio_matters (id) on delete set null,
  raw jsonb,
  synced_at timestamptz not null default now(),
  unique (clio_connection_id, clio_id)
);

create index clio_bills_org_issued_at_idx on public.clio_bills (organization_id, issued_at);

create table public.clio_bill_matters (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  bill_id uuid not null references public.clio_bills (id) on delete cascade,
  matter_id uuid not null references public.clio_matters (id) on delete cascade,
  unique (bill_id, matter_id)
);

create table public.clio_line_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  clio_id bigint not null,
  etag text,
  bill_id uuid references public.clio_bills (id) on delete set null,
  matter_id uuid references public.clio_matters (id) on delete set null,
  activity_id uuid, -- optional; activities table deferred
  clio_user_id uuid references public.clio_users (id) on delete set null,
  kind text,
  line_type text,
  date date,
  quantity numeric(18,4),
  price numeric(18,4),
  sub_total numeric(18,2),
  tax numeric(18,2),
  secondary_tax numeric(18,2),
  total numeric(18,2),
  description text,
  note text,
  raw jsonb,
  synced_at timestamptz not null default now(),
  unique (clio_connection_id, clio_id)
);

create table public.clio_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  clio_connection_id uuid not null references public.clio_connections (id) on delete cascade,
  clio_id bigint not null,
  etag text,
  date date,
  amount numeric(18,2),
  interest boolean default false,
  voided_at timestamptz,
  payment_type text,
  bill_id uuid references public.clio_bills (id) on delete set null,
  matter_id uuid references public.clio_matters (id) on delete set null,
  parent_clio_id bigint,
  parent_type text,
  is_valid boolean not null default true,
  raw jsonb,
  synced_at timestamptz not null default now(),
  unique (clio_connection_id, clio_id)
);

create index clio_allocations_org_date_idx on public.clio_allocations (organization_id, date);

-- ---------------------------------------------------------------------------
-- Compensation
-- ---------------------------------------------------------------------------

create table public.compensation_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'retired')),
  effective_from date not null,
  effective_to date,
  version int not null default 1,
  supersedes_policy_id uuid references public.compensation_policies (id),
  rules jsonb not null,
  created_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger compensation_policies_updated_at
  before update on public.compensation_policies
  for each row execute function public.set_updated_at();

create table public.calculation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  policy_id uuid not null references public.compensation_policies (id),
  policy_version int not null,
  period_start date not null,
  period_end date not null,
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'approved', 'void', 'superseded')),
  engine_version text not null,
  input_snapshot_hash text,
  totals jsonb not null default '{}'::jsonb,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id),
  superseded_by_run_id uuid references public.calculation_runs (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger calculation_runs_updated_at
  before update on public.calculation_runs
  for each row execute function public.set_updated_at();

create table public.calculation_line_results (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  run_id uuid not null references public.calculation_runs (id) on delete cascade,
  attorney_id uuid references public.attorneys (id) on delete set null,
  matter_id uuid references public.clio_matters (id) on delete set null,
  bill_id uuid references public.clio_bills (id) on delete set null,
  allocation_id uuid references public.clio_allocations (id) on delete set null,
  credit_type text not null,
  basis_type text not null,
  basis_amount numeric(18,2) not null default 0,
  rate_pct numeric(9,6),
  credit_amount numeric(18,2) not null default 0,
  currency char(3) not null default 'USD',
  explanation jsonb not null default '{}'::jsonb,
  needs_review boolean not null default false,
  review_reason text
);

create index calculation_line_results_run_attorney_idx
  on public.calculation_line_results (run_id, attorney_id);

create index calculation_line_results_needs_review_idx
  on public.calculation_line_results (organization_id, needs_review)
  where needs_review = true;

create table public.calculation_review_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  run_id uuid not null references public.calculation_runs (id) on delete cascade,
  line_result_id uuid references public.calculation_line_results (id) on delete set null,
  clio_allocation_id uuid references public.clio_allocations (id) on delete set null,
  clio_bill_id uuid references public.clio_bills (id) on delete set null,
  status text not null default 'open'
    check (status in ('open', 'resolved', 'waived')),
  reason text,
  resolution jsonb,
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_user_id uuid references public.profiles (id),
  action text not null,
  entity_type text,
  entity_id uuid,
  before jsonb,
  after jsonb,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- OAuth state (short-lived CSRF for Clio connect)
-- ---------------------------------------------------------------------------

create table public.clio_oauth_states (
  state text primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.attorneys enable row level security;
alter table public.clio_connections enable row level security;
alter table public.clio_credential_refs enable row level security;
alter table public.sync_runs enable row level security;
alter table public.sync_cursors enable row level security;
alter table public.clio_users enable row level security;
alter table public.clio_matters enable row level security;
alter table public.clio_bills enable row level security;
alter table public.clio_bill_matters enable row level security;
alter table public.clio_line_items enable row level security;
alter table public.clio_allocations enable row level security;
alter table public.compensation_policies enable row level security;
alter table public.calculation_runs enable row level security;
alter table public.calculation_line_results enable row level security;
alter table public.calculation_review_items enable row level security;
alter table public.audit_logs enable row level security;
alter table public.clio_oauth_states enable row level security;

-- Profiles: users can read/update themselves
create policy profiles_select_self on public.profiles
  for select using (id = auth.uid());
create policy profiles_update_self on public.profiles
  for update using (id = auth.uid());

-- Organizations: members can read; insert allowed for authenticated (bootstrap)
create policy organizations_select_member on public.organizations
  for select using (id in (select public.current_org_ids()));
create policy organizations_insert_authenticated on public.organizations
  for insert with check (auth.uid() is not null);
create policy organizations_update_admin on public.organizations
  for update using (public.has_org_role(id, array['owner', 'admin']));

-- Members
create policy org_members_select on public.organization_members
  for select using (organization_id in (select public.current_org_ids()));
create policy org_members_insert on public.organization_members
  for insert with check (
    auth.uid() is not null
    and (
      user_id = auth.uid()
      or public.has_org_role(organization_id, array['owner', 'admin'])
    )
  );
create policy org_members_update on public.organization_members
  for update using (public.has_org_role(organization_id, array['owner', 'admin']));

-- Generic tenant read/write policies for org-scoped tables
create policy attorneys_all on public.attorneys
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_connections_all on public.clio_connections
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

-- Credential refs: members can see metadata but secret_ref should only be
-- read via service role in app server. Still scoped by org for defense in depth.
create policy clio_credential_refs_select on public.clio_credential_refs
  for select using (
    organization_id in (select public.current_org_ids())
    and public.has_org_role(organization_id, array['owner', 'admin', 'billing_manager'])
  );
-- No insert/update/delete for anon/authenticated — service role only for writes
-- (service role bypasses RLS). Allow admins via policy for local/dev without service key:
create policy clio_credential_refs_write on public.clio_credential_refs
  for all using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

create policy sync_runs_all on public.sync_runs
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy sync_cursors_all on public.sync_cursors
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_users_all on public.clio_users
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_matters_all on public.clio_matters
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_bills_all on public.clio_bills
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_bill_matters_all on public.clio_bill_matters
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_line_items_all on public.clio_line_items
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy clio_allocations_all on public.clio_allocations
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy compensation_policies_all on public.compensation_policies
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy calculation_runs_all on public.calculation_runs
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy calculation_line_results_all on public.calculation_line_results
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy calculation_review_items_all on public.calculation_review_items
  for all using (organization_id in (select public.current_org_ids()))
  with check (organization_id in (select public.current_org_ids()));

create policy audit_logs_select on public.audit_logs
  for select using (organization_id in (select public.current_org_ids()));
create policy audit_logs_insert on public.audit_logs
  for insert with check (organization_id in (select public.current_org_ids()));

create policy clio_oauth_states_own on public.clio_oauth_states
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());
