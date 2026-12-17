begin;

create or replace function public.validate_career_hub_dynamic_classification()
returns trigger
language plpgsql
set search_path = public,pg_temp
as $function$
begin
  if tg_table_name='career_hub_employers' then
    if tg_op='INSERT' or new.organization_type is distinct from old.organization_type then
      if not exists(select 1 from public.career_hub_organization_types where code=new.organization_type and is_active=true) then
        raise exception 'Employer organization type is not active' using errcode='22023';
      end if;
    end if;
  elsif tg_table_name='career_hub_candidate_compensation' then
    if tg_op='INSERT' or new.pay_basis is distinct from old.pay_basis then
      if not exists(select 1 from public.career_hub_pay_bases where code=new.pay_basis and is_active=true) then
        raise exception 'Candidate compensation pay basis is not active' using errcode='22023';
      end if;
    end if;
  elsif tg_table_name='career_hub_opportunity_compensation' then
    if tg_op='INSERT' or new.pay_basis is distinct from old.pay_basis then
      if not exists(select 1 from public.career_hub_pay_bases where code=new.pay_basis and is_active=true) then
        raise exception 'Opportunity compensation pay basis is not active' using errcode='22023';
      end if;
    end if;
    if tg_op='INSERT' or new.amount_basis is distinct from old.amount_basis then
      if not exists(select 1 from public.career_hub_compensation_bases where code=new.amount_basis and is_active=true) then
        raise exception 'Opportunity compensation amount basis is not active' using errcode='22023';
      end if;
    end if;
  elsif tg_table_name='career_hub_candidate_skills' then
    if tg_op='INSERT' or new.proficiency_level is distinct from old.proficiency_level then
      if not exists(select 1 from public.career_hub_skill_proficiency_levels where code=new.proficiency_level and is_active=true) then
        raise exception 'Candidate skill proficiency is not active' using errcode='22023';
      end if;
    end if;
  elsif tg_table_name='career_hub_opportunity_skills' then
    if new.minimum_proficiency is not null and (tg_op='INSERT' or new.minimum_proficiency is distinct from old.minimum_proficiency) then
      if not exists(select 1 from public.career_hub_skill_proficiency_levels where code=new.minimum_proficiency and is_active=true) then
        raise exception 'Required skill proficiency is not active' using errcode='22023';
      end if;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists career_hub_employer_classification_guard on public.career_hub_employers;
create trigger career_hub_employer_classification_guard before insert or update on public.career_hub_employers
for each row execute function public.validate_career_hub_dynamic_classification();

drop trigger if exists career_hub_candidate_compensation_classification_guard on public.career_hub_candidate_compensation;
create trigger career_hub_candidate_compensation_classification_guard before insert or update on public.career_hub_candidate_compensation
for each row execute function public.validate_career_hub_dynamic_classification();

drop trigger if exists career_hub_opportunity_compensation_classification_guard on public.career_hub_opportunity_compensation;
create trigger career_hub_opportunity_compensation_classification_guard before insert or update on public.career_hub_opportunity_compensation
for each row execute function public.validate_career_hub_dynamic_classification();

drop trigger if exists career_hub_candidate_skill_classification_guard on public.career_hub_candidate_skills;
create trigger career_hub_candidate_skill_classification_guard before insert or update on public.career_hub_candidate_skills
for each row execute function public.validate_career_hub_dynamic_classification();

drop trigger if exists career_hub_opportunity_skill_classification_guard on public.career_hub_opportunity_skills;
create trigger career_hub_opportunity_skill_classification_guard before insert or update on public.career_hub_opportunity_skills
for each row execute function public.validate_career_hub_dynamic_classification();

revoke all on function public.validate_career_hub_dynamic_classification() from public,anon,authenticated,authenticator;
commit;