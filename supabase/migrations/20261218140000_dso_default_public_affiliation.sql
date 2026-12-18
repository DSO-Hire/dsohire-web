-- A DSO-wide default for new practices: show the group's name on their job
-- listings, or not. Every way a practice is created (add, bulk import,
-- onboarding) starts from this, and the add form asks it outright. Default
-- true keeps today's behavior for every existing DSO until they change it.
alter table public.dsos
  add column if not exists default_public_affiliation boolean not null default true;

comment on column public.dsos.default_public_affiliation is
  'Starting value of dso_locations.public_dso_affiliation for newly created practices. Set in Settings > Affiliation.';
