-- Guest applicants' resumes live under guest/<candidate id>/..., but the only
-- employer read rule matched account holders' folders, so an employer could
-- never open a guest's resume (found 2026-12-17 with the first real one).
-- An employer may read exactly the file attached to an application on one of
-- their own jobs, nothing else.

create policy "Resumes: DSO read guest application resumes"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(objects.name))[1] = 'guest'
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.resume_url = objects.name
        and a.candidate_id::text = (storage.foldername(objects.name))[2]
        and j.dso_id = public.current_dso_id()
    )
  );

-- Once a guest claims their account, they can open what they uploaded.
create policy "Resumes: candidate read claimed guest resumes"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(objects.name))[1] = 'guest'
    and exists (
      select 1
      from public.candidates c
      where c.auth_user_id = auth.uid()
        and c.id::text = (storage.foldername(objects.name))[2]
    )
  );
