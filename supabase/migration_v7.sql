-- Run once in the SQL Editor (adds refill tracking and course length to medicines). Safe to run again.
-- Each medicine row is one dose time; the app keeps these values the same on every row of one medicine.
alter table medicines
  add column if not exists stock int check (stock >= 0),            -- pills you have now (null = not tracked)
  add column if not exists pack_size int,                           -- last amount bought, offered again when you tap "Refilled"
  add column if not exists pills_per_dose int not null default 1,
  add column if not exists course_days int check (course_days > 0), -- prescribed length in days (null = ongoing)
  add column if not exists start_date date default current_date,
  add column if not exists refill_days int not null default 7,      -- remind when this many days of pills are left
  add column if not exists refill_snooze date;                      -- "Remind tomorrow": hide the refill reminder until this day
