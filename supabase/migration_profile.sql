-- Already set up MediMind before the PDF feature? Run just this file in the Supabase SQL Editor.
create table health_profile(
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  full_name text, date_of_birth date, blood_group text, conditions text, struggles text,
  updated_at timestamptz default now());
alter table health_profile enable row level security;
create policy "own row" on health_profile for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
