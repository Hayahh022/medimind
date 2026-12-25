-- MediMind security hardening (SEC-1 .. SEC-4). Safe to run more than once. Run in: Supabase > SQL Editor > New query.
-- Afterwards run tests/rls.sql in the same editor: every line must say PASS.

-- SEC-1: the signed-out ("anon") role may not touch any health table at all. Only logged-in users can.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- SEC-2: row-level security stays ON for every table (re-asserted here so nothing is left open).
do $$ declare t text; begin
  foreach t in array array['medicines','dose_logs','allergies','emergency_contacts','health_profile','symptom_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  if to_regclass('public.push_subscriptions') is not null then execute 'alter table public.push_subscriptions enable row level security'; end if;
end $$;

-- SEC-5: input validation inside the database too (the app checks as well, but the database has the last word).
-- NOT VALID = rows saved before today are left alone; every new or changed row must pass.
do $$ begin
  alter table medicines add constraint medicines_len check (char_length(name) between 1 and 120 and char_length(coalesce(dose,'')) <= 60
    and char_length(coalesce(purpose,'')) <= 300 and char_length(coalesce(if_missed,'')) <= 300) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table allergies add constraint allergies_len check (char_length(allergen) between 1 and 120 and char_length(coalesce(reaction,'')) <= 300) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table emergency_contacts add constraint contacts_len check (char_length(name) between 1 and 400 and phone ~ '^[0-9+()\-\. ]{3,25}$') not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table health_profile add constraint profile_len check (char_length(coalesce(full_name,'')) <= 120 and char_length(coalesce(blood_group,'')) <= 5
    and char_length(coalesce(conditions,'')) <= 1000 and char_length(coalesce(struggles,'')) <= 1000) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table symptom_logs add constraint symptoms_len check (char_length(symptom) between 1 and 120 and char_length(coalesce(note,'')) <= 1000) not valid;
exception when duplicate_object then null; end $$;

-- SEC-2: caregiver links. A patient shares READ-ONLY access with one person; the patient can revoke it at any time.
create table if not exists caregiver_links(
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null default auth.uid() references auth.users on delete cascade,
  caregiver_id uuid not null references auth.users on delete cascade,
  status text not null default 'active' check (status in ('active','revoked')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (patient_id, caregiver_id),
  check (patient_id <> caregiver_id));
alter table caregiver_links enable row level security;
revoke all on caregiver_links from anon;
-- The patient manages their own links. The caregiver can see links made to them and can walk away (delete), nothing more.
drop policy if exists "patient manages" on caregiver_links;
create policy "patient manages" on caregiver_links for all to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
drop policy if exists "caregiver sees own links" on caregiver_links;
create policy "caregiver sees own links" on caregiver_links for select to authenticated using (caregiver_id = auth.uid());
drop policy if exists "caregiver can leave" on caregiver_links;
create policy "caregiver can leave" on caregiver_links for delete to authenticated using (caregiver_id = auth.uid());

-- true only while the link is active and not expired
create or replace function public.is_caregiver_of(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.caregiver_links l where l.patient_id = p and l.caregiver_id = auth.uid()
                 and l.status = 'active' and (l.expires_at is null or l.expires_at > now()));
$$;
revoke all on function public.is_caregiver_of(uuid) from public, anon;
grant execute on function public.is_caregiver_of(uuid) to authenticated;

-- Share with someone by email. It answers the same way whether or not that email has an account, so nobody can use it to find out who uses MediMind.
create or replace function public.share_with_caregiver(p_email text, p_days int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into cid from auth.users where lower(email) = lower(trim(p_email));
  if cid is not null and cid <> auth.uid() then
    insert into public.caregiver_links(patient_id, caregiver_id, status, expires_at)
    values (auth.uid(), cid, 'active', case when p_days > 0 then now() + make_interval(days => p_days) end)
    on conflict (patient_id, caregiver_id) do update set status = 'active', expires_at = excluded.expires_at;
  end if;
end $$;
revoke all on function public.share_with_caregiver(text, int) from public, anon;
grant execute on function public.share_with_caregiver(text, int) to authenticated;

-- Read-only access for an active caregiver. No insert/update/delete policy is given, so they cannot change anything.
-- (Emergency contacts and push subscriptions are never shared.)
do $$ declare t text; begin
  foreach t in array array['medicines','dose_logs','allergies','symptom_logs','health_profile'] loop
    execute format('drop policy if exists "caregiver read" on public.%I', t);
    execute format('create policy "caregiver read" on public.%I for select to authenticated using (public.is_caregiver_of(user_id))', t);
  end loop; end $$;

-- SEC-4: private storage for prescription images and PDFs. Never public. One folder per user (<user id>/<file>).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prescriptions', 'prescriptions', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];
do $$ declare op text; begin
  foreach op in array array['select','insert','update','delete'] loop
    execute format('drop policy if exists "prescriptions own folder %s" on storage.objects', op);
  end loop; end $$;
create policy "prescriptions own folder select" on storage.objects for select to authenticated
  using (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prescriptions own folder insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prescriptions own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prescriptions own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text);
