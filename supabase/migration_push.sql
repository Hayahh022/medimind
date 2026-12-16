-- OPTIONAL: only needed for reminders that arrive when the browser is closed (Web Push). Run once in the SQL Editor.
create table if not exists push_subscriptions(
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh text not null, auth text not null, tz text not null default 'UTC',
  prefs jsonb not null default '{}', sent jsonb not null default '{}', updated_at timestamptz default now());
alter table push_subscriptions enable row level security;
create policy "own subscriptions" on push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
