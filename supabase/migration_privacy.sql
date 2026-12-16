-- Lets a logged-in user delete their own account. Everything they own is removed too
-- (every table references auth.users with ON DELETE CASCADE). Run once in the SQL Editor.
create or replace function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
