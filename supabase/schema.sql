create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  instrument text not null default '',
  role text not null default 'musician' check (role in ('musician', 'coordinator')),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  starts_at timestamptz not null,
  location text not null default '',
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  musician_id uuid not null references public.profiles (id) on delete cascade,
  function_name text not null check (char_length(trim(function_name)) between 1 and 100),
  response text not null default 'pending' check (response in ('pending', 'confirmed', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, musician_id, function_name)
);

create index if not exists events_starts_at_idx on public.events (starts_at);
create index if not exists assignments_musician_id_idx on public.assignments (musician_id);
create index if not exists assignments_event_id_idx on public.assignments (event_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, instrument, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Novo músico'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'instrument'), ''), ''),
    'musician'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_coordinator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'coordinator'
  );
$$;

revoke all on function public.is_coordinator() from public;
grant execute on function public.is_coordinator() to authenticated;

create or replace function public.is_approved_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and (approved_at is not null or role = 'coordinator')
  );
$$;

revoke all on function public.is_approved_member() from public;
grant execute on function public.is_approved_member() to authenticated;

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.role is distinct from old.role or new.approved_at is distinct from old.approved_at)
     and (select auth.uid()) is not null
     and not (select public.is_coordinator()) then
    raise exception 'Only a coordinator can change profile access';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
  before update on public.profiles
  for each row execute procedure public.protect_profile_role();

create or replace function public.protect_assignment_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or (select public.is_coordinator()) then
    new.updated_at = now();
    return new;
  end if;

  if new.event_id is distinct from old.event_id
     or new.musician_id is distinct from old.musician_id
     or new.function_name is distinct from old.function_name then
    raise exception 'Musicians can only update their response';
  end if;

  if new.response not in ('confirmed', 'declined') then
    raise exception 'Invalid response';
  end if;

  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists protect_assignment_changes on public.assignments;
create trigger protect_assignment_changes
  before update on public.assignments
  for each row execute procedure public.protect_assignment_changes();

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.assignments enable row level security;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.assignments to authenticated;

drop policy if exists "Signed-in members can read profiles" on public.profiles;
create policy "Signed-in members can read profiles"
  on public.profiles for select to authenticated
  using ((select public.is_approved_member()) or id = (select auth.uid()));

drop policy if exists "Members can update their profile" on public.profiles;
create policy "Members can update their profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.is_coordinator()))
  with check (id = (select auth.uid()) or (select public.is_coordinator()));

drop policy if exists "Signed-in members can read events" on public.events;
create policy "Signed-in members can read events"
  on public.events for select to authenticated
  using ((select public.is_approved_member()));

drop policy if exists "Coordinators can insert events" on public.events;
create policy "Coordinators can insert events"
  on public.events for insert to authenticated
  with check ((select public.is_coordinator()));

drop policy if exists "Coordinators can update events" on public.events;
create policy "Coordinators can update events"
  on public.events for update to authenticated
  using ((select public.is_coordinator()))
  with check ((select public.is_coordinator()));

drop policy if exists "Coordinators can delete events" on public.events;
create policy "Coordinators can delete events"
  on public.events for delete to authenticated
  using ((select public.is_coordinator()));

drop policy if exists "Signed-in members can read assignments" on public.assignments;
create policy "Signed-in members can read assignments"
  on public.assignments for select to authenticated
  using ((select public.is_approved_member()));

drop policy if exists "Coordinators can insert assignments" on public.assignments;
create policy "Coordinators can insert assignments"
  on public.assignments for insert to authenticated
  with check ((select public.is_coordinator()));

drop policy if exists "Coordinators or assigned musicians can update assignments" on public.assignments;
create policy "Coordinators or assigned musicians can update assignments"
  on public.assignments for update to authenticated
  using (
    (select public.is_coordinator())
    or ((select public.is_approved_member()) and musician_id = (select auth.uid()))
  )
  with check (
    (select public.is_coordinator())
    or ((select public.is_approved_member()) and musician_id = (select auth.uid()))
  );

drop policy if exists "Coordinators can delete assignments" on public.assignments;
create policy "Coordinators can delete assignments"
  on public.assignments for delete to authenticated
  using ((select public.is_coordinator()));
