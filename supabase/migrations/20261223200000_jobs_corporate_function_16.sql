-- The job form gained four corporate functions on 2026-06-09 (#51) but this
-- rule was never widened, so saving a job under any of them failed.
-- Only adds values: every existing row still passes.
-- Keep in sync with src/lib/corporate/functions.ts (functions.test.ts checks).

alter table public.jobs
  drop constraint jobs_corporate_function_check,
  add constraint jobs_corporate_function_check
  check (
    corporate_function is null
    or corporate_function in (
      'finance-accounting',
      'marketing',
      'operations',
      'hr-recruiting',
      'it-engineering',
      'legal-compliance',
      'real-estate-facilities',
      'ma-corporate-development',
      'training-development',
      'supply-chain-procurement',
      'clinical-operations',
      'business-development',
      'revenue-cycle-management',
      'credentialing-enrollment',
      'data-analytics',
      'patient-contact-center'
    )
  );
