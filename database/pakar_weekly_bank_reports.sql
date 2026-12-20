begin;
create table if not exists public.pakar_bank_weekly (
 bank_id text not null references public.pakar_visit_banks(bank_id),
 week_start_jdn integer not null check (week_start_jdn between 2400000 and 2800000),
 weekly_unique integer check (weekly_unique >= 0),
 confirmed_cumulative integer check (confirmed_cumulative >= 0),
 weekly_success numeric(5,2) check (weekly_success between 0 and 100),
 cumulative_success numeric(5,2) check (cumulative_success between 0 and 100),
 updated_at timestamptz not null default now(),
 primary key (bank_id, week_start_jdn)
);
alter table public.pakar_bank_weekly enable row level security;
revoke all on public.pakar_bank_weekly from anon, authenticated;
grant select,insert,update on public.pakar_bank_weekly to service_role;
grant select,insert,update on public.pakar_visit_banks to service_role;
create table if not exists public.pakar_bank_change_history (
 id bigint generated always as identity primary key,
 source_table text not null,
 before_change jsonb not null,
 changed_at timestamptz not null default now()
);
alter table public.pakar_bank_change_history enable row level security;
revoke all on public.pakar_bank_change_history from anon, authenticated;
grant insert, select on public.pakar_bank_change_history to service_role;
create or replace function public.pakar_archive_bank_change() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 insert into public.pakar_bank_change_history(source_table,before_change) values (TG_TABLE_NAME,to_jsonb(old));
 return new;
end; $$;
revoke execute on function public.pakar_archive_bank_change() from public, anon, authenticated;
grant execute on function public.pakar_archive_bank_change() to service_role;
create or replace trigger pakar_bank_archive before update on public.pakar_visit_banks for each row when (old is distinct from new) execute function public.pakar_archive_bank_change();
create or replace trigger pakar_weekly_archive before update on public.pakar_bank_weekly for each row when (old is distinct from new) execute function public.pakar_archive_bank_change();
commit;