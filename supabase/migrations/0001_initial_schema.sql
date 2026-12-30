-- Dotted Phase 1: Initial Schema, RLS Policies, Immutability Triggers & Atomic Approval RPC
-- Enforces strict tenant isolation (designers) and zero direct table access for guests (anon).

create extension if not exists "pgcrypto";

-- =============================================================================
-- ENUMS
-- =============================================================================
create type public.plan_tier as enum ('free', 'studio_pro');
create type public.version_status as enum ('draft', 'in_review', 'changes_requested', 'approved_locked');
create type public.project_bucket as enum ('needs_you', 'waiting_on_client', 'approved');
create type public.asset_source as enum ('upload', 'figma');
create type public.pin_status as enum ('open', 'resolved');
create type public.author_type as enum ('designer', 'client');
create type public.ai_processing_status as enum ('disabled', 'pending', 'done', 'failed');
create type public.task_clarity as enum ('clear', 'needs_clarification');
create type public.task_status as enum ('draft', 'open', 'done', 'dismissed');
create type public.task_origin as enum ('ai', 'manual');
create type public.conflict_severity as enum ('likely', 'possible');
create type public.conflict_status as enum ('open', 'dismissed', 'resolved');
create type public.change_request_status as enum ('open', 'acknowledged', 'incorporated');
create type public.event_actor_type as enum ('designer', 'client', 'system');

-- =============================================================================
-- TABLES
-- =============================================================================
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  studio_name text not null default '',
  plan public.plan_tier not null default 'free',
  preferred_language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  client_name text not null default '',
  revision_limit integer not null default 2 check (revision_limit >= 0),
  ai_enabled boolean not null default true,
  final_approver_name text,
  final_approver_email text,
  figma_file_key text,
  bucket public.project_bucket not null default 'needs_you',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  storage_bucket text not null check (storage_bucket in ('artwork', 'audio', 'receipts')),
  storage_path text not null,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  sha256 text not null,
  source public.asset_source not null default 'upload',
  figma_node_id text,
  created_at timestamptz not null default now()
);

create table public.versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  label text not null,
  status public.version_status not null default 'draft',
  counts_as_revision boolean not null default true,
  waived_as_designer_error boolean not null default false,
  waiver_note text,
  changelog text not null default '',
  published_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, version_number)
);

create table public.layers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  asset_id uuid not null references public.assets (id),
  name text not null,
  sort_order integer not null default 0,
  sha256 text not null,
  created_at timestamptz not null default now()
);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Client review link',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.reviewers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  share_link_id uuid references public.share_links (id) on delete set null,
  display_name text not null,
  email text,
  is_final_approver boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.pins (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  layer_id uuid not null references public.layers (id) on delete cascade,
  pin_number integer not null check (pin_number >= 1),
  x_pct numeric(6, 3) not null check (x_pct >= 0 and x_pct <= 100),
  y_pct numeric(6, 3) not null check (y_pct >= 0 and y_pct <= 100),
  status public.pin_status not null default 'open',
  created_by_reviewer_id uuid references public.reviewers (id) on delete set null,
  created_by_user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (layer_id, pin_number)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  layer_id uuid not null references public.layers (id) on delete cascade,
  pin_id uuid references public.pins (id) on delete set null,
  author_type public.author_type not null,
  author_user_id uuid references public.profiles (id) on delete set null,
  author_reviewer_id uuid references public.reviewers (id) on delete set null,
  body text not null,
  client_temp_id text,
  sent_to_client boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.audio_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  layer_id uuid references public.layers (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete set null,
  asset_id uuid not null references public.assets (id),
  duration_sec integer not null check (duration_sec >= 1 and duration_sec <= 120),
  waveform_peaks jsonb not null default '[]'::jsonb,
  transcript_raw text,
  transcript_language text,
  ai_status public.ai_processing_status not null default 'pending',
  ai_error text,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  layer_id uuid references public.layers (id) on delete set null,
  source_pin_id uuid references public.pins (id) on delete set null,
  source_comment_id uuid references public.comments (id) on delete set null,
  source_audio_note_id uuid references public.audio_notes (id) on delete set null,
  source_timestamp_sec integer check (source_timestamp_sec is null or source_timestamp_sec >= 0),
  title text not null,
  clarity public.task_clarity not null default 'clear',
  status public.task_status not null default 'draft',
  origin public.task_origin not null default 'manual',
  shared_with_client boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.conflicts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  layer_id uuid references public.layers (id) on delete set null,
  source_a_ref text not null,
  source_a_quote text not null,
  source_b_ref text not null,
  source_b_quote text not null,
  severity public.conflict_severity not null default 'possible',
  status public.conflict_status not null default 'open',
  dismissed_reason text,
  created_at timestamptz not null default now()
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  receipt_code text not null unique,
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null unique references public.versions (id) on delete restrict,
  approver_name text not null,
  approver_email text not null,
  verified_at_utc timestamptz not null default now(),
  approver_tz text not null default 'UTC',
  open_pin_count integer not null default 0 check (open_pin_count >= 0),
  open_pins_acknowledged boolean not null default false,
  layer_fingerprints jsonb not null default '[]'::jsonb,
  pdf_asset_id uuid references public.assets (id),
  created_at timestamptz not null default now()
);

create table public.change_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  locked_version_id uuid not null references public.versions (id) on delete restrict,
  approval_id uuid not null references public.approvals (id) on delete restrict,
  reviewer_id uuid references public.reviewers (id) on delete set null,
  body text not null,
  status public.change_request_status not null default 'open',
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid references public.versions (id) on delete set null,
  actor_type public.event_actor_type not null,
  actor_id uuid,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Server-only security tables (zero client policies)
create table public.approval_otps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  version_id uuid not null references public.versions (id) on delete cascade,
  email text not null,
  code_hash text not null,
  salt text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  bucket_key text not null,
  window_start timestamptz not null,
  request_count integer not null default 1,
  primary key (bucket_key, window_start)
);

-- =============================================================================
-- INDEXES
-- =============================================================================
create index idx_projects_owner on public.projects (owner_id);
create index idx_versions_project on public.versions (project_id, version_number desc);
create index idx_layers_version on public.layers (version_id, sort_order);
create index idx_pins_layer on public.pins (layer_id);
create index idx_comments_version on public.comments (version_id, created_at);
create index idx_tasks_version on public.tasks (version_id);
create index idx_conflicts_version on public.conflicts (version_id);
create index idx_events_project on public.events (project_id, created_at desc);

-- =============================================================================
-- HELPERS & IMMUTABILITY TRIGGERS
-- =============================================================================
create or replace function public.is_project_owner(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.owner_id = auth.uid()
  );
$$;

create or replace function public.prevent_mutation_when_locked()
returns trigger
language plpgsql
as $$
declare
  v_version_id uuid;
  v_status public.version_status;
begin
  v_version_id := coalesce(new.version_id, old.version_id);
  select status into v_status from public.versions where id = v_version_id;
  if v_status = 'approved_locked' then
    raise exception 'Version % is approved and locked; edits are rejected.', v_version_id
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_layers_lock before insert or update or delete on public.layers
  for each row execute function public.prevent_mutation_when_locked();
create trigger trg_pins_lock before insert or update or delete on public.pins
  for each row execute function public.prevent_mutation_when_locked();
create trigger trg_comments_lock before insert or update or delete on public.comments
  for each row execute function public.prevent_mutation_when_locked();
create trigger trg_audio_lock before insert or update or delete on public.audio_notes
  for each row execute function public.prevent_mutation_when_locked();

create or replace function public.prevent_locked_version_update()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'approved_locked' then
    raise exception 'Locked versions cannot be modified or deleted.'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_versions_immutable before update or delete on public.versions
  for each row execute function public.prevent_locked_version_update();

create or replace function public.prevent_immutable_record_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Records in % are immutable.', tg_table_name
    using errcode = 'check_violation';
end;
$$;

create trigger trg_approvals_immutable before update or delete on public.approvals
  for each row execute function public.prevent_immutable_record_mutation();
create trigger trg_events_immutable before update or delete on public.events
  for each row execute function public.prevent_immutable_record_mutation();

-- =============================================================================
-- ROW LEVEL SECURITY (DEFAULT DENY; ZERO ANON POLICIES)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.assets enable row level security;
alter table public.versions enable row level security;
alter table public.layers enable row level security;
alter table public.share_links enable row level security;
alter table public.reviewers enable row level security;
alter table public.pins enable row level security;
alter table public.comments enable row level security;
alter table public.audio_notes enable row level security;
alter table public.tasks enable row level security;
alter table public.conflicts enable row level security;
alter table public.approvals enable row level security;
alter table public.change_requests enable row level security;
alter table public.events enable row level security;
alter table public.approval_otps enable row level security;
alter table public.rate_limits enable row level security;

-- Profiles (own row only; plan cannot be self-escalated)
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid() and plan = 'free');
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and plan = (select p.plan from public.profiles p where p.id = auth.uid()));

-- Projects
create policy projects_all_own on public.projects
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Assets
create policy assets_all_own on public.assets
  for all to authenticated
  using (owner_id = auth.uid() and public.is_project_owner(project_id))
  with check (owner_id = auth.uid() and public.is_project_owner(project_id));

-- Project-scoped designer tables
create policy versions_all_own on public.versions
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy layers_all_own on public.layers
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy share_links_all_own on public.share_links
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy reviewers_select_own on public.reviewers
  for select to authenticated using (public.is_project_owner(project_id));

create policy pins_all_own on public.pins
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy comments_all_own on public.comments
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy audio_notes_all_own on public.audio_notes
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy tasks_all_own on public.tasks
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy conflicts_all_own on public.conflicts
  for all to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy approvals_select_own on public.approvals
  for select to authenticated using (public.is_project_owner(project_id));

create policy change_requests_select_own on public.change_requests
  for select to authenticated using (public.is_project_owner(project_id));
create policy change_requests_update_own on public.change_requests
  for update to authenticated
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));

create policy events_select_own on public.events
  for select to authenticated using (public.is_project_owner(project_id));

-- =============================================================================
-- ATOMIC APPROVAL TRANSACTION (CALLED BY SERVICE ROLE EDGE FUNCTION ONLY)
-- =============================================================================
create or replace function public.approve_version_atomic(
  p_project_id uuid,
  p_version_id uuid,
  p_receipt_code text,
  p_approver_name text,
  p_approver_email text,
  p_approver_tz text,
  p_open_pins_acknowledged boolean
)
returns public.approvals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest_id uuid;
  v_status public.version_status;
  v_open_pins integer;
  v_fingerprints jsonb;
  v_approval public.approvals;
begin
  select id into v_latest_id
  from public.versions
  where project_id = p_project_id
    and published_at is not null
  order by version_number desc
  limit 1;

  if v_latest_id is null or v_latest_id <> p_version_id then
    raise exception 'Only the latest published version can be approved.'
      using errcode = 'check_violation';
  end if;

  select status into v_status
  from public.versions
  where id = p_version_id
  for update;

  if v_status = 'approved_locked' then
    raise exception 'Version is already approved and locked.'
      using errcode = 'unique_violation';
  end if;

  select count(*) into v_open_pins
  from public.pins
  where version_id = p_version_id and status = 'open';

  if v_open_pins > 0 and not p_open_pins_acknowledged then
    raise exception 'Open pins must be acknowledged before approval.'
      using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('layer_id', l.id, 'name', l.name, 'sha256', l.sha256) order by l.sort_order), '[]'::jsonb)
  into v_fingerprints
  from public.layers l
  where l.version_id = p_version_id;

  insert into public.approvals (
    receipt_code, project_id, version_id, approver_name, approver_email,
    approver_tz, open_pin_count, open_pins_acknowledged, layer_fingerprints
  ) values (
    p_receipt_code, p_project_id, p_version_id, p_approver_name, p_approver_email,
    p_approver_tz, v_open_pins, p_open_pins_acknowledged, v_fingerprints
  ) returning * into v_approval;

  update public.versions
  set status = 'approved_locked', locked_at = now()
  where id = p_version_id;

  update public.projects
  set bucket = 'approved', updated_at = now()
  where id = p_project_id;

  insert into public.events (project_id, version_id, actor_type, event_type, payload)
  values (
    p_project_id,
    p_version_id,
    'client',
    'version.approved_locked',
    jsonb_build_object('receipt_code', p_receipt_code, 'approver_email', p_approver_email)
  );

  return v_approval;
end;
$$;

revoke execute on function public.approve_version_atomic from public, anon, authenticated;

-- Private storage buckets (access via signed URLs only)
insert into storage.buckets (id, name, public)
values
  ('artwork', 'artwork', false),
  ('audio', 'audio', false),
  ('receipts', 'receipts', false)
on conflict (id) do nothing;
