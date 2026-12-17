begin;
alter table public.career_hub_employer_verification_documents
  add column if not exists updated_at timestamptz not null default now();
commit;