begin;

create table public.schedule_holidays (
  date date primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100)
);

alter table public.schedule_holidays enable row level security;
grant select, insert, update, delete on public.schedule_holidays to authenticated;
grant select on public.schedule_holidays to service_role;

create policy "Staff read schedule holidays" on public.schedule_holidays
  for select to authenticated using ((select public.get_user_role()) in ('admin', 'instructor'));
create policy "Admins manage schedule holidays" on public.schedule_holidays
  for all to authenticated using ((select public.get_user_role()) = 'admin')
  with check ((select public.get_user_role()) = 'admin');

create function public.prevent_period_on_holiday() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(742013, new.date - date '2000-01-01');
  if exists (select 1 from public.schedule_holidays h where h.date = new.date) then
    raise exception 'This date is a holiday. Remove the holiday before scheduling periods.';
  end if;
  return new;
end;
$$;

create trigger prevent_period_on_holiday before insert or update of date on public.periods
  for each row execute function public.prevent_period_on_holiday();

create function public.clear_holiday_periods() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize holiday creation with scheduling, then lock periods against new attendance FK references.
  perform pg_advisory_xact_lock(742013, new.date - date '2000-01-01');
  perform 1 from public.periods where date = new.date order by id for update;
  if exists (
    select 1 from public.attendance a join public.periods p on p.id = a.period_id
    where p.date = new.date
  ) then
    raise exception 'Attendance has already been marked for this date. Existing records were kept.';
  end if;
  delete from public.periods where date = new.date;
  return new;
end;
$$;

-- AFTER keeps the cleanup behind the holiday table's write policies.
create trigger clear_holiday_periods after insert or update of date on public.schedule_holidays
  for each row execute function public.clear_holiday_periods();

revoke all on function public.prevent_period_on_holiday() from public;
revoke all on function public.clear_holiday_periods() from public;
commit;
