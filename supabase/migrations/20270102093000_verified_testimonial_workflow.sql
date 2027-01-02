alter table public.testimonials
  add column if not exists level_id text references public.curriculum_levels(id) on delete set null,
  add column if not exists group_id text references public.curriculum_groups(id) on delete set null,
  add column if not exists level_name_snapshot text,
  add column if not exists group_name_snapshot text,
  add column if not exists institution_name text,
  add column if not exists display_name_snapshot text,
  add column if not exists publication_consent boolean not null default false,
  add column if not exists display_name_consent boolean not null default false,
  add column if not exists institution_consent boolean not null default false,
  add column if not exists consented_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists verification_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists moderation_reason text,
  add column if not exists withdrawn_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists testimonials_publication_scope_idx
  on public.testimonials (level_id, group_id, created_at desc)
  where status = 'approved' and publication_consent = true and withdrawn_at is null;

create unique index if not exists testimonials_one_active_per_pathway_idx
  on public.testimonials (user_id, level_id)
  where status in ('pending', 'approved') and withdrawn_at is null and level_id is not null;

create table if not exists public.testimonial_moderation_events (
  id uuid primary key default gen_random_uuid(),
  testimonial_id uuid not null references public.testimonials(id) on delete cascade,
  moderator_id uuid not null references auth.users(id) on delete restrict,
  previous_status text,
  new_status text not null check (new_status in ('approved', 'rejected')),
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists testimonial_moderation_events_testimonial_idx
  on public.testimonial_moderation_events (testimonial_id, created_at desc);

alter table public.testimonial_moderation_events enable row level security;
revoke all on table public.testimonial_moderation_events from public, anon, authenticated;
grant all on table public.testimonial_moderation_events to service_role;

alter table public.testimonials enable row level security;

comment on column public.testimonials.verification_snapshot is
  'Server-generated evidence snapshot at submission; never supplied by the client.';
comment on column public.testimonials.publication_consent is
  'Explicit permission for the testimonial text to be published.';
comment on column public.testimonials.display_name_consent is
  'Separate permission to publish the learner display name.';
comment on column public.testimonials.institution_consent is
  'Separate permission to publish the supplied institution name.';

revoke insert, update, delete on table public.testimonials from anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.log_testimonial_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status
    and new.status in ('approved', 'rejected')
    and new.reviewed_by is not null then
    insert into public.testimonial_moderation_events (
      testimonial_id,
      moderator_id,
      previous_status,
      new_status,
      reason,
      metadata
    ) values (
      new.id,
      new.reviewed_by,
      old.status,
      new.status,
      new.moderation_reason,
      jsonb_build_object('source', 'database_status_trigger')
    );
  end if;
  return new;
end;
$$;

revoke all on function private.log_testimonial_status_change() from public, anon, authenticated;

drop trigger if exists testimonials_status_audit_trigger on public.testimonials;
create trigger testimonials_status_audit_trigger
after update of status on public.testimonials
for each row
execute function private.log_testimonial_status_change();
