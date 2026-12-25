-- SEC-9: cross-user access tests, at the database level. Paste into Supabase > SQL Editor and run (or: scripts/run-rls-tests.sh).
-- Everything happens inside one transaction that is ROLLED BACK at the end: no data is left behind.
-- The result appears as a red message listing every check: each line must start with PASS and the last line must say ALL PASSED. Any FAIL means a user could see or change someone else's data: do NOT release.
begin;
create table public.__results(ts timestamptz default clock_timestamp(), n text, ok boolean);
alter table public.__results disable row level security;   -- Supabase switches RLS on for every new table automatically; this scratch table must be writable
grant insert on public.__results to anon, authenticated;
create function public.__t(n text, ok boolean) returns void language sql as $f$ insert into public.__results(n, ok) values (n, ok) $f$;
grant execute on function public.__t(text, boolean) to anon, authenticated;

insert into auth.users(id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'synthetic-a@example.test'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'synthetic-b@example.test'),
  ('cccccccc-0000-4000-8000-000000000003', 'synthetic-c@example.test');

-- A creates one row in every table (as A, through the same rules the app is under)
do $$ declare mid uuid; begin
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  set local role authenticated;
  insert into medicines(name, dose, time) values ('Synthetic-Med-A', '1 tab', '08:00') returning id into mid;
  insert into dose_logs(medicine_id, day) values (mid, current_date);
  insert into allergies(allergen) values ('Synthetic-Allergen-A');
  insert into emergency_contacts(name, phone) values ('Synthetic Contact A', '+910000000000');
  insert into health_profile(full_name) values ('Synthetic Person A');
  insert into symptom_logs(symptom, severity, day) values ('Synthetic symptom', 2, current_date);
  perform public.__t('A can save own rows in every table', true);
  reset role;
exception when others then reset role; perform public.__t('A can save own rows in every table (error: '||sqlerrm||')', false); end $$;

-- B is a different, signed-in user
do $$ declare n int; aid uuid := 'aaaaaaaa-0000-4000-8000-000000000001'; tbl text; mid uuid; begin
  perform set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
  set local role authenticated;
  foreach tbl in array array['medicines','dose_logs','allergies','emergency_contacts','health_profile','symptom_logs'] loop
    execute format('select count(*) from public.%I', tbl) into n;
    perform public.__t('B reads 0 of A''s rows in '||tbl, n = 0);
    execute format('with u as (delete from public.%I where user_id = %L returning 1) select count(*) from u', tbl, aid) into n;
    perform public.__t('B deletes 0 of A''s rows in '||tbl, n = 0);
  end loop;
  with u as (update medicines set name = 'HACKED' where user_id = aid returning 1) select count(*) into n from u;
  perform public.__t('B updates 0 of A''s medicines', n = 0);
  with u as (update health_profile set full_name = 'HACKED' where user_id = aid returning 1) select count(*) into n from u;
  perform public.__t('B updates 0 of A''s health profile', n = 0);
  -- B tries to write rows that claim to belong to A
  foreach tbl in array array['medicines','allergies','emergency_contacts','symptom_logs','health_profile'] loop
    begin
      if tbl = 'medicines' then insert into medicines(user_id, name, time) values (aid, 'x', '08:00');
      elsif tbl = 'allergies' then insert into allergies(user_id, allergen) values (aid, 'x');
      elsif tbl = 'emergency_contacts' then insert into emergency_contacts(user_id, name, phone) values (aid, 'x', '123');
      elsif tbl = 'symptom_logs' then insert into symptom_logs(user_id, symptom, severity, day) values (aid, 'x', 1, current_date);
      else insert into health_profile(user_id, full_name) values (aid, 'x'); end if;
      perform public.__t('B cannot insert a '||tbl||' row as A', false);
    exception when insufficient_privilege then perform public.__t('B cannot insert a '||tbl||' row as A', true);
              when others then perform public.__t('B cannot insert a '||tbl||' row as A (blocked: '||sqlstate||')', true); end;
  end loop;
  -- B's own row cannot be handed over to A
  insert into medicines(name, time) values ('Synthetic-Med-B', '09:00') returning id into mid;
  begin update medicines set user_id = aid where id = mid; perform public.__t('B cannot give own row to A', false);
  exception when others then perform public.__t('B cannot give own row to A', true); end;
  -- B cannot log a dose against A's medicine
  reset role; select id into mid from medicines where name = 'Synthetic-Med-A'; set local role authenticated;
  begin insert into dose_logs(medicine_id, day) values (mid, current_date + 1); perform public.__t('B cannot log a dose on A''s medicine', false);
  exception when others then perform public.__t('B cannot log a dose on A''s medicine', true); end;
  reset role;
end $$;

-- Signed-out visitor (anon key only)
do $$ declare n int; tbl text; begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  foreach tbl in array array['medicines','dose_logs','allergies','emergency_contacts','health_profile','symptom_logs','caregiver_links'] loop
    begin execute format('select count(*) from public.%I', tbl) into n; perform public.__t('signed-out visitor refused on '||tbl, false);
    exception when insufficient_privilege then perform public.__t('signed-out visitor refused on '||tbl, true); end;
  end loop;
  begin insert into medicines(user_id, name, time) values ('aaaaaaaa-0000-4000-8000-000000000001','x','08:00'); perform public.__t('signed-out visitor cannot insert', false);
  exception when others then perform public.__t('signed-out visitor cannot insert', true); end;
  reset role;
end $$;

-- Caregiver links: read-only, only while active, only for the people the patient chose
do $$ declare n int; aid uuid := 'aaaaaaaa-0000-4000-8000-000000000001'; begin
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  set local role authenticated;
  perform public.share_with_caregiver('synthetic-b@example.test');
  perform public.share_with_caregiver('nobody-here@example.test');           -- must not error, so it cannot be used to find out who has an account
  select count(*) into n from caregiver_links; perform public.__t('sharing with an unknown email silently creates nothing', n = 1);
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
  set local role authenticated;
  select count(*) into n from medicines where user_id = aid; perform public.__t('active caregiver B can read A''s medicines', n = 1);
  select count(*) into n from dose_logs where user_id = aid; perform public.__t('active caregiver B can read A''s dose logs', n = 1);
  select count(*) into n from allergies where user_id = aid; perform public.__t('active caregiver B can read A''s allergies', n = 1);
  select count(*) into n from symptom_logs where user_id = aid; perform public.__t('active caregiver B can read A''s symptoms', n = 1);
  select count(*) into n from health_profile where user_id = aid; perform public.__t('active caregiver B can read A''s profile', n = 1);
  select count(*) into n from emergency_contacts where user_id = aid; perform public.__t('caregiver B can NOT read A''s emergency contacts', n = 0);
  with u as (update medicines set name = 'HACKED' where user_id = aid returning 1) select count(*) into n from u;
  perform public.__t('caregiver B cannot change A''s medicines', n = 0);
  with u as (delete from allergies where user_id = aid returning 1) select count(*) into n from u;
  perform public.__t('caregiver B cannot delete A''s allergies', n = 0);
  begin insert into medicines(user_id, name, time) values (aid, 'x', '08:00'); perform public.__t('caregiver B cannot add medicines for A', false);
  exception when others then perform public.__t('caregiver B cannot add medicines for A', true); end;
  begin insert into caregiver_links(patient_id, caregiver_id) values (aid, 'bbbbbbbb-0000-4000-8000-000000000002'); perform public.__t('caregiver cannot make a link for someone else', false);
  exception when others then perform public.__t('caregiver cannot make a link for someone else', true); end;
  reset role;

  -- C was never linked
  perform set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'cccccccc-0000-4000-8000-000000000003', true);
  set local role authenticated;
  select count(*) into n from medicines where user_id = aid; perform public.__t('unlinked user C reads 0 of A''s medicines', n = 0);
  select count(*) into n from caregiver_links; perform public.__t('C cannot see anyone''s links', n = 0);
  reset role;

  -- A revokes: access ends immediately
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  set local role authenticated; update caregiver_links set status = 'revoked'; reset role;
  perform set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
  set local role authenticated;
  select count(*) into n from medicines where user_id = aid; perform public.__t('after revoke, B reads 0 of A''s medicines', n = 0);
  reset role;

  -- an expired link gives nothing either
  update caregiver_links set status = 'active', expires_at = now() - interval '1 minute';
  perform set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
  set local role authenticated;
  select count(*) into n from medicines where user_id = aid; perform public.__t('after expiry, B reads 0 of A''s medicines', n = 0);
  reset role;
end $$;

-- Private storage: one folder per user, never public
do $$ declare n int; begin
  perform public.__t('prescriptions bucket exists and is private', exists (select 1 from storage.buckets where id = 'prescriptions' and public = false));
  perform set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  set local role authenticated;
  insert into storage.objects(bucket_id, name) values ('prescriptions', 'aaaaaaaa-0000-4000-8000-000000000001/rx1.pdf');
  perform public.__t('A can store a file in A''s own folder', true);
  begin insert into storage.objects(bucket_id, name) values ('prescriptions', 'bbbbbbbb-0000-4000-8000-000000000002/planted.pdf'); perform public.__t('A cannot write into B''s folder', false);
  exception when others then perform public.__t('A cannot write into B''s folder', true); end;
  begin insert into storage.objects(bucket_id, name) values ('prescriptions', 'loose-file.pdf'); perform public.__t('files outside a user folder are refused', false);
  exception when others then perform public.__t('files outside a user folder are refused', true); end;
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'prescriptions'; perform public.__t('B sees 0 of A''s files', n = 0);
  begin   -- Supabase itself forbids deleting from storage tables with SQL; either way (refused, or 0 rows) B deletes nothing
    with u as (delete from storage.objects where bucket_id = 'prescriptions' returning 1) select count(*) into n from u; perform public.__t('B deletes 0 of A''s files', n = 0);
  exception when others then perform public.__t('B cannot delete A''s files (refused)', true); end;
  reset role;
  perform public.__t('A''s file is still there afterwards', (select count(*) from storage.objects where name = 'aaaaaaaa-0000-4000-8000-000000000001/rx1.pdf') = 1);
  set local role anon;
  begin select count(*) into n from storage.objects; perform public.__t('signed-out visitor sees 0 files', n = 0);
  exception when insufficient_privilege then perform public.__t('signed-out visitor sees 0 files', true); end;
  reset role;
end $$;

-- Identifiers are random UUIDs, not counters
select public.__t('primary keys are uuid on every table', (
  select count(*) = 0 from information_schema.columns c
  where c.table_schema = 'public' and c.table_name in ('medicines','dose_logs','allergies','emergency_contacts','symptom_logs','caregiver_links') and c.column_name = 'id' and c.data_type <> 'uuid'));
select public.__t('every public table has row-level security on', (
  select count(*) = 0 from pg_tables t where t.schemaname = 'public' and t.tablename <> '__results' and not t.rowsecurity));
-- Show the report as an "error" on purpose: that makes the database undo everything above, so no test data is left behind.
do $$ declare r text; bad int; begin
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || n, E'\n' order by ts), count(*) filter (where not ok) into r, bad from public.__results;
  raise exception E'TEST REPORT (this red message is expected; nothing was saved)\n%\n\n%', r,
    case when bad = 0 then 'RESULT: ALL PASSED' else 'RESULT: ' || bad || ' FAILED - do not release' end;
end $$;
rollback;
