-- Reminder frequency. Null repeat_unit = every day, so existing medicines are unchanged. Safe to run twice.
alter table public.medicines
  add column if not exists repeat_unit text check (repeat_unit in ('day','week','month')),
  add column if not exists repeat_every int default 1 check (repeat_every between 1 and 365),
  add column if not exists repeat_days int[],
  add column if not exists repeat_start date;
