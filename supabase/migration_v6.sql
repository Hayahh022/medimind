-- Run once in the SQL Editor (adds duration and time to symptom entries). Safe to run again.
alter table symptom_logs add column if not exists duration text, add column if not exists at_time text;
