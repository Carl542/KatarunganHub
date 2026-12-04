-- The Express API authorizes access to these tables using the service role.
-- Browser sessions only need to read their own profile.
alter table public.complaint_categories enable row level security;
alter table public.priority_levels enable row level security;
alter table public.complaints enable row level security;
alter table public.case_assignments enable row level security;
alter table public.case_status_logs enable row level security;
alter table public.mediation_schedules enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.files_attachments enable row level security;
alter table public.system_settings enable row level security;
alter table public.pangkat_formations enable row level security;
alter table public.attendance_records enable row level security;
alter table public.documents enable row level security;
alter table public.lupon_profiles enable row level security;

revoke all on table public.complaint_categories, public.priority_levels,
  public.complaints, public.case_assignments, public.case_status_logs,
  public.mediation_schedules, public.notifications, public.audit_logs,
  public.files_attachments, public.system_settings, public.pangkat_formations,
  public.attendance_records, public.documents, public.lupon_profiles
  from public, anon, authenticated;

revoke all on table public.profiles from public, anon, authenticated;
grant select (id, full_name, role, status) on public.profiles to authenticated;

update storage.buckets set public = false where id = 'case-documents';
create policy "Case documents are served by the API"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'case-documents')
  with check (bucket_id <> 'case-documents');
