begin;

create or replace function public.career_hub_admin_allowed(p_actor_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public,pg_temp
as $function$
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  );
$function$;

create or replace function public.create_career_hub_faq_version(p_actor_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_id uuid;
  v_version integer;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select coalesce(max(version),0)+1 into v_version from public.career_hub_faq_versions;
  insert into public.career_hub_faq_versions(version,status,created_by)
  values(v_version,'draft',p_actor_id) returning id into v_id;
  return jsonb_build_object('success',true,'faq_version_id',v_id,'version',v_version);
end;
$function$;

create or replace function public.save_career_hub_faq_item(
  p_actor_id uuid,p_faq_version_id uuid,p_item_id uuid,p_category text,p_question text,p_answer text,p_display_order integer,p_is_active boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_id uuid;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  if not exists(select 1 from public.career_hub_faq_versions where id=p_faq_version_id and status='draft') then
    raise exception 'Only draft FAQ versions can be edited' using errcode='42501';
  end if;
  if char_length(btrim(p_category)) not between 2 and 80
    or char_length(btrim(p_question)) not between 8 and 300
    or char_length(btrim(p_answer)) not between 20 and 4000
    or p_display_order<0 then
    raise exception 'FAQ content is invalid' using errcode='22023';
  end if;

  if p_item_id is null then
    insert into public.career_hub_faq_items(faq_version_id,category,question,answer,display_order,is_active)
    values(p_faq_version_id,btrim(p_category),btrim(p_question),btrim(p_answer),p_display_order,coalesce(p_is_active,true))
    returning id into v_id;
  else
    update public.career_hub_faq_items
    set category=btrim(p_category),question=btrim(p_question),answer=btrim(p_answer),
        display_order=p_display_order,is_active=coalesce(p_is_active,true),updated_at=now()
    where id=p_item_id and faq_version_id=p_faq_version_id
    returning id into v_id;
    if v_id is null then raise exception 'FAQ item not found in this draft version' using errcode='P0002'; end if;
  end if;

  return jsonb_build_object('success',true,'faq_item_id',v_id);
end;
$function$;

create or replace function public.activate_career_hub_faq_version(p_actor_id uuid,p_faq_version_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_version integer;
  v_count integer;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select version into v_version from public.career_hub_faq_versions where id=p_faq_version_id and status='draft' for update;
  if not found then raise exception 'Draft FAQ version not found' using errcode='P0002'; end if;
  select count(*) into v_count from public.career_hub_faq_items where faq_version_id=p_faq_version_id and is_active=true;
  if v_count=0 then raise exception 'An FAQ version must contain at least one active question' using errcode='22023'; end if;
  update public.career_hub_faq_versions set status='retired',effective_until=now() where status='active';
  update public.career_hub_faq_versions set status='active',effective_from=now(),effective_until=null,approved_by=p_actor_id,approved_at=now() where id=p_faq_version_id;
  return jsonb_build_object('success',true,'version',v_version,'status','active');
end;
$function$;

create or replace function public.save_career_hub_compensation_policy(p_actor_id uuid,p_policy jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_version integer;
  v_id uuid;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  if jsonb_typeof(p_policy)<>'object'
    or not (p_policy ?& array['policy_key','employment_type_id','qualification_level_id','benchmark_amount','currency_code','compensation_period_id','benchmark_scope','policy_statement']) then
    raise exception 'Compensation policy details are incomplete' using errcode='22023';
  end if;
  if char_length(btrim(p_policy->>'policy_key')) not between 3 and 100
    or char_length(btrim(p_policy->>'benchmark_scope')) not between 10 and 2000
    or char_length(btrim(p_policy->>'policy_statement')) not between 20 and 4000
    or (p_policy->>'benchmark_amount')::numeric<=0 then
    raise exception 'Compensation policy details are invalid' using errcode='22023';
  end if;
  select coalesce(max(version),0)+1 into v_version from public.career_hub_compensation_policies where policy_key=p_policy->>'policy_key';
  insert into public.career_hub_compensation_policies(
    policy_key,version,status,employment_type_id,qualification_level_id,benchmark_amount,
    currency_code,compensation_period_id,benchmark_scope,policy_statement,effective_from,
    supersedes_policy_id,created_by
  ) values(
    p_policy->>'policy_key',v_version,'draft',(p_policy->>'employment_type_id')::uuid,
    (p_policy->>'qualification_level_id')::uuid,(p_policy->>'benchmark_amount')::numeric,
    upper(p_policy->>'currency_code'),(p_policy->>'compensation_period_id')::uuid,
    btrim(p_policy->>'benchmark_scope'),btrim(p_policy->>'policy_statement'),
    coalesce(nullif(p_policy->>'effective_from','')::timestamptz,now()),
    nullif(p_policy->>'supersedes_policy_id','')::uuid,p_actor_id
  ) returning id into v_id;
  return jsonb_build_object('success',true,'policy_id',v_id,'version',v_version);
end;
$function$;

create or replace function public.activate_career_hub_compensation_policy(p_actor_id uuid,p_policy_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_policy public.career_hub_compensation_policies%rowtype;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select * into v_policy from public.career_hub_compensation_policies where id=p_policy_id and status='draft' for update;
  if not found then raise exception 'Draft compensation policy not found' using errcode='P0002'; end if;
  if v_policy.policy_key='full_time_certificate_baseline'
    and v_policy.currency_code='UGX'
    and v_policy.benchmark_amount<500000 then
    raise exception 'The full-time certificate benchmark cannot be lower than the configured platform starting benchmark' using errcode='22023';
  end if;
  update public.career_hub_compensation_policies
  set status='retired',effective_until=now(),updated_at=now()
  where policy_key=v_policy.policy_key and status='active';
  update public.career_hub_compensation_policies
  set status='active',effective_from=now(),effective_until=null,approved_by=p_actor_id,approved_at=now(),updated_at=now()
  where id=p_policy_id;
  return jsonb_build_object('success',true,'policy_id',p_policy_id,'version',v_policy.version,'status','active');
end;
$function$;

create or replace function public.create_career_hub_exchange_rate(
  p_actor_id uuid,p_base_currency char(3),p_quote_currency char(3),p_rate numeric,p_source text,p_effective_from timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_id uuid;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  if p_base_currency=p_quote_currency or p_rate<=0 or char_length(btrim(p_source)) not between 2 and 120 then
    raise exception 'Exchange rate details are invalid' using errcode='22023';
  end if;
  insert into public.career_hub_exchange_rates(
    base_currency_code,quote_currency_code,rate,rate_source,status,effective_from,created_by
  ) values(p_base_currency,p_quote_currency,p_rate,btrim(p_source),'draft',coalesce(p_effective_from,now()),p_actor_id)
  returning id into v_id;
  return jsonb_build_object('success',true,'exchange_rate_id',v_id,'status','draft');
end;
$function$;

create or replace function public.activate_career_hub_exchange_rate(p_actor_id uuid,p_exchange_rate_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_rate public.career_hub_exchange_rates%rowtype;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select * into v_rate from public.career_hub_exchange_rates where id=p_exchange_rate_id and status='draft' for update;
  if not found then raise exception 'Draft exchange rate not found' using errcode='P0002'; end if;
  update public.career_hub_exchange_rates
  set status='expired',effective_until=least(coalesce(effective_until,now()),now())
  where base_currency_code=v_rate.base_currency_code and quote_currency_code=v_rate.quote_currency_code and status='active';
  update public.career_hub_exchange_rates
  set status='active',approved_by=p_actor_id,approved_at=now()
  where id=p_exchange_rate_id;
  return jsonb_build_object('success',true,'exchange_rate_id',p_exchange_rate_id,'status','active');
end;
$function$;

create or replace function public.save_career_hub_matching_policy(p_actor_id uuid,p_weights jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_version integer;
  v_total numeric;
  v_id uuid;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  if jsonb_typeof(p_weights)<>'object' or jsonb_object_length(p_weights)<>10 then
    raise exception 'Matching weights must define all ten dimensions' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_each_text(p_weights) e where e.key not in ('qualification','credentials','experience','discipline','skills','location','employment_type','work_arrangement','availability','salary') or e.value !~ '^\d+(\.\d+)?$') then
    raise exception 'Matching weights contain an invalid dimension' using errcode='22023';
  end if;
  select sum(value::numeric) into v_total from jsonb_each_text(p_weights);
  if v_total<>100 or exists(select 1 from jsonb_each_text(p_weights) where value::numeric<0) then
    raise exception 'Matching weights must total 100 and cannot be negative' using errcode='22023';
  end if;
  select coalesce(max(version),0)+1 into v_version from public.career_hub_matching_policies;
  insert into public.career_hub_matching_policies(version,status,dimension_weights,effective_from,created_by)
  values(v_version,'draft',p_weights,now(),p_actor_id)
  returning id into v_id;
  return jsonb_build_object('success',true,'matching_policy_id',v_id,'version',v_version);
end;
$function$;

create or replace function public.activate_career_hub_matching_policy(p_actor_id uuid,p_policy_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_version integer;
begin
  if not public.career_hub_admin_allowed(p_actor_id) then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select version into v_version from public.career_hub_matching_policies where id=p_policy_id and status='draft' for update;
  if not found then raise exception 'Draft matching policy not found' using errcode='P0002'; end if;
  update public.career_hub_matching_policies set status='retired',effective_until=now() where status='active';
  update public.career_hub_matching_policies set status='active',effective_from=now(),effective_until=null,approved_by=p_actor_id,approved_at=now() where id=p_policy_id;
  return jsonb_build_object('success',true,'matching_policy_id',p_policy_id,'version',v_version,'status','active');
end;
$function$;

revoke all on function public.career_hub_admin_allowed(uuid),
  public.create_career_hub_faq_version(uuid),
  public.save_career_hub_faq_item(uuid,uuid,uuid,text,text,text,integer,boolean),
  public.activate_career_hub_faq_version(uuid,uuid),
  public.save_career_hub_compensation_policy(uuid,jsonb),
  public.activate_career_hub_compensation_policy(uuid,uuid),
  public.create_career_hub_exchange_rate(uuid,char,char,numeric,text,timestamptz),
  public.activate_career_hub_exchange_rate(uuid,uuid),
  public.save_career_hub_matching_policy(uuid,jsonb),
  public.activate_career_hub_matching_policy(uuid,uuid)
from public,anon,authenticated,authenticator;

grant execute on function public.career_hub_admin_allowed(uuid),
  public.create_career_hub_faq_version(uuid),
  public.save_career_hub_faq_item(uuid,uuid,uuid,text,text,text,integer,boolean),
  public.activate_career_hub_faq_version(uuid,uuid),
  public.save_career_hub_compensation_policy(uuid,jsonb),
  public.activate_career_hub_compensation_policy(uuid,uuid),
  public.create_career_hub_exchange_rate(uuid,char,char,numeric,text,timestamptz),
  public.activate_career_hub_exchange_rate(uuid,uuid),
  public.save_career_hub_matching_policy(uuid,jsonb),
  public.activate_career_hub_matching_policy(uuid,uuid)
to service_role;

commit;