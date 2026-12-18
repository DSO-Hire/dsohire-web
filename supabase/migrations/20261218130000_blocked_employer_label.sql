-- Candidates can block an office by its practice name. When that practice
-- hides its DSO affiliation, showing the DSO's name back to the candidate in
-- their own block list would reveal the parent, so we store the name they
-- picked and show that. Additive and nullable: existing rows keep showing the
-- DSO name.
alter table public.candidate_blocked_employers
  add column if not exists blocked_label text;

comment on column public.candidate_blocked_employers.blocked_label is
  'What the candidate chose to block (practice or DSO name, as shown in search). Displayed in their block list instead of the DSO name.';
