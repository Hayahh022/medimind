-- Run this once in Supabase: SQL Editor > New query > paste > Run.
create table medicines(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, dose text, time time not null, created_at timestamptz default now());
create table dose_logs(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  medicine_id uuid not null references medicines on delete cascade,
  day date not null, taken_at timestamptz default now(), unique(medicine_id, day));
create table allergies(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  allergen text not null, reaction text);
create table emergency_contacts(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, phone text not null);

-- Row-level security: the DATABASE refuses other users' rows, even if app code has a bug.
do $$ declare t text; begin
  foreach t in array array['medicines','allergies','emergency_contacts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "own rows" on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop; end $$;
alter table dose_logs enable row level security;
-- A dose log may only point at a medicine the same user owns.
create policy "own rows" on dose_logs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from medicines m where m.id = medicine_id and m.user_id = auth.uid()));

-- Health profile (added with the PDF summary)
create table health_profile(
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  full_name text, date_of_birth date, blood_group text, conditions text, struggles text,
  updated_at timestamptz default now());
alter table health_profile enable row level security;
create policy "own row" on health_profile for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Delete-my-account function
create or replace function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- UI redesign additions
alter table medicines add column if not exists purpose text, add column if not exists if_missed text;
create table if not exists symptom_logs(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  symptom text not null, severity int not null check (severity between 1 and 5),
  note text, day date not null, logged_at timestamptz default now());
alter table symptom_logs enable row level security;
create policy "own rows" on symptom_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- v6 additions
alter table symptom_logs add column if not exists duration text, add column if not exists at_time text;

-- v7 additions (refill tracking and course length)
alter table medicines
   add column if not exists stock int check (stock >= 0),            -- pills you have now (null = not tracked)
   add column if not exists pack_size int,                           -- last amount bought, offered again when you tap "Refilled"
   add column if not exists pills_per_dose int not null default 1,
   add column if not exists course_days int check (course_days > 0), -- prescribed length in days (null = ongoing)
   add column if not exists start_date date default current_date,
   add column if not exists refill_days int not null default 7,      -- remind when this many days of pills are left
   add column if not exists refill_snooze date;                      -- "Remind tomorrow": hide the refill reminder until this day

-- Reminder frequency. Null repeat_unit = every day, so existing medicines are unchanged. Safe to run twice.
alter table public.medicines
  add column if not exists repeat_unit text check (repeat_unit in ('day','week','month')),
  add column if not exists repeat_every int default 1 check (repeat_every between 1 and 365),
  add column if not exists repeat_days int[],
  add column if not exists repeat_start date;
