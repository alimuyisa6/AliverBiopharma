begin;

create index if not exists career_hub_candidate_documents_qualification_owner_idx
  on public.career_hub_candidate_documents(candidate_user_id,qualification_id);

create index if not exists career_hub_candidate_documents_credential_owner_idx
  on public.career_hub_candidate_documents(candidate_user_id,credential_id);

create index if not exists career_hub_candidate_documents_reviewed_by_idx
  on public.career_hub_candidate_documents(reviewed_by);

create or replace function public.invalidate_career_hub_candidate_document_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid;
begin
  if tg_op='UPDATE' and new.status is distinct from 'deleted' then
    return new;
  end if;

  if tg_op='DELETE' then
    v_user_id := old.candidate_user_id;
  else
    v_user_id := new.candidate_user_id;
  end if;

  update public.career_hub_candidate_profiles
  set profile_status='draft',
      submitted_at=null,
      reviewed_at=null,
      reviewed_by=null,
      review_notes=null,
      updated_at=now()
  where user_id=v_user_id
    and profile_status in ('submitted','under_review','verified','needs_changes');

  if tg_op='DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

create trigger career_hub_candidate_documents_delete_review_invalidation
after update of status on public.career_hub_candidate_documents
for each row
when (old.status is distinct from new.status and new.status='deleted')
execute function public.invalidate_career_hub_candidate_document_review();

create or replace function public.get_career_hub_candidate_review_detail(
  p_actor_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_result jsonb;
begin
  select exists(
    select 1
    from public.admin_master a
    where a.admin_id=p_actor_id
      and a.is_active=true
      and coalesce(a.is_locked,false)=false
      and (
        a.admin_role='super_admin'
        or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Career Hub review permission is required' using errcode='42501';
  end if;

  v_result := public.get_career_hub_candidate_profile_v3(p_user_id);

  if v_result is null
    or v_result->'profile' is null
    or v_result->'profile' = 'null'::jsonb then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  return v_result - 'compensation';
end;
$function$;

revoke all on function public.get_career_hub_candidate_review_detail(uuid,uuid),
  public.invalidate_career_hub_candidate_document_review()
from public, anon, authenticated, authenticator;

grant execute on function public.get_career_hub_candidate_review_detail(uuid,uuid)
to service_role;

commit;