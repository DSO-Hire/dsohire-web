-- What a fit score rests on: 'assessment', 'profile' or 'resume'. Null on older
-- rows, which the app treats as "not assessed" until they're recomputed.
alter table public.practice_fit_scores add column if not exists basis text
  check (basis in ('assessment', 'profile', 'resume'));

-- True when the applicant saw the notice that we compare their resume with the
-- job and didn't opt out. Null for applications sent before the notice existed;
-- those are never scored from the resume.
alter table public.applications add column if not exists resume_fit boolean;
comment on column public.applications.resume_fit is
  'Applicant was told their resume is compared with the job and did not opt out. Null = applied before the notice (2026-12-17).';
