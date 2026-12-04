create function public.keep_active_administrator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Serialize removals so two administrators cannot remove each other concurrently.
  perform pg_catalog.pg_advisory_xact_lock(452617, 1);

  if not exists (
    select 1 from public.profiles
    where id <> old.id and role = 'admin' and status = 'Active'
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'At least one active System Administrator must remain.';
  end if;

  return new;
end;
$$;

create trigger keep_active_administrator
before update of role, status on public.profiles
for each row
when (old.role = 'admin' and old.status = 'Active'
  and (new.role is distinct from 'admin' or new.status is distinct from 'Active'))
execute function public.keep_active_administrator();
