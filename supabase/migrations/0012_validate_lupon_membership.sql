create function public.validate_lupon_registration()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Lock the official's account until registration commits so changes to the
  -- account role or status cannot invalidate the eligibility check mid-write.
  perform 1 from public.profiles
  where id = new.profile_id and status = 'Active'
    and role in ('punong', 'secretary', 'lupon')
  for share;

  if not found then
    raise exception using errcode = 'PT422',
      message = 'Only active eligible barangay officials can be registered.';
  end if;

  if new.position is distinct from 'Lupon Member' then
    raise exception using errcode = 'PT422',
      message = 'Pangkat positions belong to individual cases.';
  end if;

  return new;
end;
$$;

create trigger validate_lupon_registration
before insert on public.lupon_profiles
for each row execute function public.validate_lupon_registration();
