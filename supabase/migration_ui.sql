-- Run once in the SQL Editor (adds medicine notes and the symptom tracker).
alter table medicines add column if not exists purpose text, add column if not exists if_missed text;
create table if not exists symptom_logs(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  symptom text not null, severity int not null check (severity between 1 and 5),
  note text, day date not null, logged_at timestamptz default now());
alter table symptom_logs enable row level security;
create policy "own rows" on symptom_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
