begin;

create index career_hub_compensation_policies_employment_type_idx
  on public.career_hub_compensation_policies(employment_type_id);
create index career_hub_compensation_policies_qualification_level_idx
  on public.career_hub_compensation_policies(qualification_level_id);
create index career_hub_compensation_policies_period_idx
  on public.career_hub_compensation_policies(compensation_period_id);
create index career_hub_compensation_policies_currency_idx
  on public.career_hub_compensation_policies(currency_code);
create index career_hub_compensation_policies_supersedes_idx
  on public.career_hub_compensation_policies(supersedes_policy_id);
create index career_hub_compensation_policies_created_by_idx
  on public.career_hub_compensation_policies(created_by);
create index career_hub_compensation_policies_approved_by_idx
  on public.career_hub_compensation_policies(approved_by);
create index career_hub_qualifications_level_idx
  on public.career_hub_qualifications(qualification_level_id);
create index career_hub_qualifications_category_idx
  on public.career_hub_qualifications(qualification_category_id);

insert into public.career_hub_qualifications (
  discipline_id,
  qualification_level_id,
  qualification_category_id,
  name,
  display_order
)
select
  d.id,
  ql.id,
  qc.id,
  q.name,
  q.display_order
from (
  values
    ('pharmacy-pharmaceutical-sciences','certificate','Certificate in Pharmaceutical Sciences',10),
    ('pharmacy-pharmaceutical-sciences','diploma','Diploma in Pharmacy',20),
    ('pharmacy-pharmaceutical-sciences','bachelors','Bachelor of Pharmacy',30),
    ('pharmacy-pharmaceutical-sciences','masters','Master''s in Pharmacy or Pharmaceutical Sciences',40),
    ('biology-biological-sciences','certificate','Certificate in Biological Sciences',10),
    ('biology-biological-sciences','diploma','Diploma in Biological Sciences',20),
    ('biology-biological-sciences','bachelors','Bachelor of Science in Biology or Biological Sciences',30),
    ('biology-biological-sciences','masters','Master''s in Biology or Biological Sciences',40),
    ('medical-laboratory-sciences','certificate','Certificate in Medical Laboratory Techniques',10),
    ('medical-laboratory-sciences','diploma','Diploma in Medical Laboratory Sciences',20),
    ('medical-laboratory-sciences','bachelors','Bachelor of Medical Laboratory Science',30),
    ('medical-laboratory-sciences','masters','Master''s in Medical Laboratory Sciences',40),
    ('biotechnology','certificate','Certificate in Biotechnology',10),
    ('biotechnology','diploma','Diploma in Biotechnology',20),
    ('biotechnology','bachelors','Bachelor of Science in Biotechnology',30),
    ('biotechnology','masters','Master''s in Biotechnology',40),
    ('biomedical-sciences','certificate','Certificate in Biomedical Sciences',10),
    ('biomedical-sciences','diploma','Diploma in Biomedical Sciences',20),
    ('biomedical-sciences','bachelors','Bachelor of Biomedical Science',30),
    ('biomedical-sciences','masters','Master''s in Biomedical Sciences',40),
    ('microbiology','certificate','Certificate in Microbiology',10),
    ('microbiology','diploma','Diploma in Microbiology',20),
    ('microbiology','bachelors','Bachelor of Science in Microbiology',30),
    ('microbiology','masters','Master''s in Microbiology',40),
    ('public-health','certificate','Certificate in Public Health',10),
    ('public-health','diploma','Diploma in Public Health',20),
    ('public-health','bachelors','Bachelor of Public Health',30),
    ('public-health','masters','Master of Public Health',40),
    ('environmental-sciences','certificate','Certificate in Environmental Sciences',10),
    ('environmental-sciences','diploma','Diploma in Environmental Sciences',20),
    ('environmental-sciences','bachelors','Bachelor of Environmental Science',30),
    ('environmental-sciences','masters','Master''s in Environmental Sciences',40),
    ('agricultural-sciences','certificate','Certificate in Agricultural Sciences',10),
    ('agricultural-sciences','diploma','Diploma in Agricultural Sciences',20),
    ('agricultural-sciences','bachelors','Bachelor of Agricultural Science',30),
    ('agricultural-sciences','masters','Master''s in Agricultural Sciences',40),
    ('science-education','certificate','Certificate in Science Education',10),
    ('science-education','diploma','Diploma in Science Education',20),
    ('science-education','bachelors','Bachelor of Science Education',30),
    ('science-education','masters','Master''s in Science Education',40),
    ('pharmaceutical-business','certificate','Certificate in Pharmaceutical Business',10),
    ('pharmaceutical-business','diploma','Diploma in Pharmaceutical Business or Supply Chain',20),
    ('pharmaceutical-business','bachelors','Bachelor''s in Pharmaceutical Business or Supply Chain',30),
    ('pharmaceutical-business','masters','Master''s in Pharmaceutical Business or Supply Chain',40),
    ('regulatory-affairs','certificate','Certificate in Regulatory Affairs',10),
    ('regulatory-affairs','diploma','Diploma in Regulatory Affairs',20),
    ('regulatory-affairs','bachelors','Bachelor''s in Regulatory Affairs or a related science',30),
    ('regulatory-affairs','masters','Master''s in Regulatory Affairs',40)
) as q(discipline_slug, level_code, name, display_order)
join public.career_hub_disciplines d on d.slug = q.discipline_slug
join public.career_hub_qualification_levels ql on ql.code = q.level_code
join public.career_hub_qualification_categories qc on qc.code = 'academic'
where not exists (
  select 1
  from public.career_hub_qualifications existing
  where existing.discipline_id = d.id
    and existing.qualification_level_id = ql.id
    and existing.qualification_category_id = qc.id
    and existing.name = q.name
);

commit;