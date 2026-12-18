begin;

update public.career_hub_registry_requirements r
set authority_url=coalesce((
  select s.authority_url
  from public.career_hub_sector_regulators s
  where s.country_code=r.country_code
    and s.is_active=true
    and s.applies_to_types @> array[r.organization_type]
    and s.scope_code=case
      when r.organization_type='pharmacy' then 'pharmacy'
      when r.organization_type='hospital' then 'health_facility'
      when r.organization_type='laboratory' then case
        when exists (
          select 1 from public.career_hub_sector_regulators lab
          where lab.country_code=r.country_code and lab.scope_code='laboratory'
            and lab.is_active=true and lab.applies_to_types @> array['laboratory']
        ) then 'laboratory'
        else 'health_facility'
      end
    end
  order by s.jurisdiction_required, s.authority_name
  limit 1
),r.authority_url)
where r.requirement_code='sector_operating_authorisation'
  and r.organization_type in ('pharmacy','hospital','laboratory');

commit;
