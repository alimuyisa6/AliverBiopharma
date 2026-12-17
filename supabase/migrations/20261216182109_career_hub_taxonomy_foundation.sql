begin;

create table public.career_hub_disciplines (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_disciplines_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table public.career_hub_specialisations (
  id uuid primary key default gen_random_uuid(),
  discipline_id uuid not null references public.career_hub_disciplines(id) on delete restrict,
  slug text not null,
  name text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (discipline_id, slug),
  constraint career_hub_specialisations_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table public.career_hub_qualification_levels (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  rank_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_qualification_levels_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_qualification_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_qualification_categories_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_qualifications (
  id uuid primary key default gen_random_uuid(),
  discipline_id uuid references public.career_hub_disciplines(id) on delete restrict,
  qualification_level_id uuid not null references public.career_hub_qualification_levels(id) on delete restrict,
  qualification_category_id uuid not null references public.career_hub_qualification_categories(id) on delete restrict,
  name text not null,
  awarding_body text,
  country_code char(2),
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_qualifications_country_code check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

create table public.career_hub_professional_credentials (
  id uuid primary key default gen_random_uuid(),
  discipline_id uuid references public.career_hub_disciplines(id) on delete restrict,
  code text not null unique,
  name text not null,
  issuing_authority text,
  country_code char(2),
  credential_kind text not null,
  requires_verification boolean not null default true,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_professional_credentials_kind check (credential_kind in ('licence', 'registration', 'certification', 'membership', 'other')),
  constraint career_hub_professional_credentials_country_code check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

create table public.career_hub_skill_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_skill_categories_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_skills (
  id uuid primary key default gen_random_uuid(),
  skill_category_id uuid not null references public.career_hub_skill_categories(id) on delete restrict,
  discipline_id uuid references public.career_hub_disciplines(id) on delete restrict,
  code text not null unique,
  name text not null,
  description text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_skills_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_employment_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  is_full_time boolean not null default false,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_employment_types_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_work_arrangements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_work_arrangements_code_format check (code ~ '^[a-z0-9_]+$')
);

create table public.career_hub_compensation_periods (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  periods_per_year numeric(8,2) not null,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint career_hub_compensation_periods_periods_per_year check (periods_per_year > 0)
);

create table public.career_hub_currencies (
  code char(3) primary key,
  name text not null,
  minor_unit smallint not null default 2,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint career_hub_currencies_code_format check (code ~ '^[A-Z]{3}$'),
  constraint career_hub_currencies_minor_unit check (minor_unit between 0 and 4)
);

create table public.career_hub_compensation_policies (
  id uuid primary key default gen_random_uuid(),
  policy_key text not null,
  version integer not null,
  status text not null default 'draft',
  employment_type_id uuid not null references public.career_hub_employment_types(id) on delete restrict,
  qualification_level_id uuid not null references public.career_hub_qualification_levels(id) on delete restrict,
  benchmark_amount numeric(14,2) not null,
  currency_code char(3) not null references public.career_hub_currencies(code) on delete restrict,
  compensation_period_id uuid not null references public.career_hub_compensation_periods(id) on delete restrict,
  benchmark_scope text not null,
  policy_statement text not null,
  effective_from timestamptz not null,
  effective_until timestamptz,
  supersedes_policy_id uuid references public.career_hub_compensation_policies(id) on delete restrict,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (policy_key, version),
  constraint career_hub_compensation_policies_status check (status in ('draft', 'active', 'superseded', 'withdrawn')),
  constraint career_hub_compensation_policies_amount check (benchmark_amount > 0),
  constraint career_hub_compensation_policies_effective_range check (effective_until is null or effective_until > effective_from),
  constraint career_hub_compensation_policies_approval check (
    (status <> 'active') or (approved_at is not null and approved_by is not null)
  )
);

create unique index career_hub_compensation_policies_one_active
  on public.career_hub_compensation_policies(policy_key)
  where status = 'active';

create index career_hub_specialisations_discipline_active_order_idx
  on public.career_hub_specialisations(discipline_id, is_active, display_order);

create index career_hub_qualifications_discipline_level_idx
  on public.career_hub_qualifications(discipline_id, qualification_level_id, is_active);

create index career_hub_credentials_discipline_active_idx
  on public.career_hub_professional_credentials(discipline_id, is_active);

create index career_hub_skills_category_active_idx
  on public.career_hub_skills(skill_category_id, is_active, display_order);

create index career_hub_skills_discipline_active_idx
  on public.career_hub_skills(discipline_id, is_active);

create index career_hub_compensation_policies_active_idx
  on public.career_hub_compensation_policies(status, effective_from desc);

alter table public.career_hub_disciplines enable row level security;
alter table public.career_hub_specialisations enable row level security;
alter table public.career_hub_qualification_levels enable row level security;
alter table public.career_hub_qualification_categories enable row level security;
alter table public.career_hub_qualifications enable row level security;
alter table public.career_hub_professional_credentials enable row level security;
alter table public.career_hub_skill_categories enable row level security;
alter table public.career_hub_skills enable row level security;
alter table public.career_hub_employment_types enable row level security;
alter table public.career_hub_work_arrangements enable row level security;
alter table public.career_hub_compensation_periods enable row level security;
alter table public.career_hub_currencies enable row level security;
alter table public.career_hub_compensation_policies enable row level security;

revoke all on public.career_hub_disciplines, public.career_hub_specialisations,
  public.career_hub_qualification_levels, public.career_hub_qualification_categories,
  public.career_hub_qualifications, public.career_hub_professional_credentials,
  public.career_hub_skill_categories, public.career_hub_skills,
  public.career_hub_employment_types, public.career_hub_work_arrangements,
  public.career_hub_compensation_periods, public.career_hub_currencies,
  public.career_hub_compensation_policies from public, anon, authenticated;

grant all on public.career_hub_disciplines, public.career_hub_specialisations,
  public.career_hub_qualification_levels, public.career_hub_qualification_categories,
  public.career_hub_qualifications, public.career_hub_professional_credentials,
  public.career_hub_skill_categories, public.career_hub_skills,
  public.career_hub_employment_types, public.career_hub_work_arrangements,
  public.career_hub_compensation_periods, public.career_hub_currencies,
  public.career_hub_compensation_policies to service_role;

insert into public.career_hub_disciplines (slug, name, description, display_order)
values
  ('pharmacy-pharmaceutical-sciences', 'Pharmacy and Pharmaceutical Sciences', 'Pharmacy practice, pharmaceutical sciences, medicines development, and related professional work.', 10),
  ('biology-biological-sciences', 'Biology and Biological Sciences', 'Biological research, applied biology, and related scientific roles.', 20),
  ('medical-laboratory-sciences', 'Medical and Laboratory Sciences', 'Clinical laboratory practice, diagnostics, and laboratory science roles.', 30),
  ('biotechnology', 'Biotechnology', 'Biotechnology research, production, and applied biological technologies.', 40),
  ('biomedical-sciences', 'Biomedical Sciences', 'Biomedical research and laboratory-based health sciences.', 50),
  ('microbiology', 'Microbiology', 'Microbiology, bacteriology, virology, mycology, and related work.', 60),
  ('public-health', 'Public Health', 'Population health, epidemiology, health promotion, and public health programmes.', 70),
  ('environmental-sciences', 'Environmental Sciences', 'Environmental monitoring, assessment, conservation, and applied environmental science.', 80),
  ('agricultural-sciences', 'Agricultural Sciences', 'Agricultural research, crop and animal science, and applied agricultural work.', 90),
  ('science-education', 'Science Education', 'Science teaching, curriculum, laboratory instruction, and science learning support.', 100),
  ('pharmaceutical-business', 'Pharmaceutical Business', 'Pharmaceutical distribution, commercial operations, supply, and business functions.', 110),
  ('regulatory-affairs', 'Regulatory Affairs', 'Regulatory compliance, product registration, quality systems, and related functions.', 120)
on conflict (slug) do nothing;

insert into public.career_hub_qualification_levels (code, name, rank_order)
values
  ('certificate', 'Certificate', 10),
  ('diploma', 'Diploma', 20),
  ('advanced_diploma', 'Advanced Diploma', 30),
  ('bachelors', 'Bachelor''s Degree', 40),
  ('postgraduate_diploma', 'Postgraduate Diploma', 50),
  ('masters', 'Master''s Degree', 60),
  ('doctorate', 'Doctorate', 70),
  ('professional_qualification', 'Professional Qualification', 80),
  ('other', 'Other Qualification', 90)
on conflict (code) do nothing;

insert into public.career_hub_qualification_categories (code, name, description, display_order)
values
  ('academic', 'Academic Qualification', 'Formal academic awards from recognised institutions.', 10),
  ('professional', 'Professional Qualification', 'Professional awards and specialist qualifications.', 20),
  ('vocational', 'Vocational Qualification', 'Vocational and technical awards.', 30),
  ('licence', 'Professional Licence', 'A licence authorising regulated professional practice.', 40),
  ('registration', 'Professional Registration', 'Registration with a recognised professional authority.', 50)
on conflict (code) do nothing;

insert into public.career_hub_skill_categories (code, name, display_order)
values
  ('laboratory', 'Laboratory and Technical Skills', 10),
  ('clinical', 'Clinical and Diagnostic Skills', 20),
  ('research', 'Research and Data Skills', 30),
  ('quality_regulatory', 'Quality and Regulatory Skills', 40),
  ('business_operations', 'Business and Operations Skills', 50),
  ('education_communication', 'Education and Communication Skills', 60),
  ('digital', 'Digital and Software Skills', 70),
  ('field_environmental', 'Field and Environmental Skills', 80)
on conflict (code) do nothing;

insert into public.career_hub_employment_types (code, name, description, is_full_time, display_order)
values
  ('full_time', 'Full-time', 'Ongoing or fixed-term employment on a full-time schedule.', true, 10),
  ('part_time', 'Part-time', 'Employment with fewer scheduled hours than a full-time role.', false, 20),
  ('contract', 'Contract', 'Work engaged under a defined contract and duration.', false, 30),
  ('internship', 'Internship', 'Structured supervised work experience or training placement.', false, 40),
  ('temporary', 'Temporary', 'Employment for a limited period or defined temporary need.', false, 50),
  ('volunteer', 'Volunteer', 'Unpaid voluntary service.', false, 60)
on conflict (code) do nothing;

insert into public.career_hub_work_arrangements (code, name, description, display_order)
values
  ('on_site', 'On-site', 'Work performed at the employer''s designated work location.', 10),
  ('hybrid', 'Hybrid', 'A combination of on-site and remote work.', 20),
  ('remote', 'Remote', 'Work performed remotely without routine on-site attendance.', 30),
  ('field_based', 'Field-based', 'Work performed primarily at field sites or distributed locations.', 40)
on conflict (code) do nothing;

insert into public.career_hub_compensation_periods (code, name, periods_per_year, display_order)
values
  ('hourly', 'Per hour', 2080, 10),
  ('daily', 'Per day', 260, 20),
  ('weekly', 'Per week', 52, 30),
  ('monthly', 'Per month', 12, 40),
  ('annual', 'Per year', 1, 50)
on conflict (code) do nothing;

insert into public.career_hub_currencies (code, name, minor_unit)
values
  ('UGX', 'Ugandan Shilling', 0),
  ('USD', 'United States Dollar', 2),
  ('EUR', 'Euro', 2),
  ('KES', 'Kenyan Shilling', 2),
  ('TZS', 'Tanzanian Shilling', 2),
  ('RWF', 'Rwandan Franc', 0)
on conflict (code) do nothing;

insert into public.career_hub_specialisations (discipline_id, slug, name, display_order)
select d.id, s.slug, s.name, s.display_order
from public.career_hub_disciplines d
join (values
  ('pharmacy-pharmaceutical-sciences', 'community-pharmacy', 'Community Pharmacy', 10),
  ('pharmacy-pharmaceutical-sciences', 'hospital-pharmacy', 'Hospital Pharmacy', 20),
  ('pharmacy-pharmaceutical-sciences', 'clinical-pharmacy', 'Clinical Pharmacy', 30),
  ('pharmacy-pharmaceutical-sciences', 'pharmacology', 'Pharmacology', 40),
  ('pharmacy-pharmaceutical-sciences', 'pharmaceutics', 'Pharmaceutics', 50),
  ('pharmacy-pharmaceutical-sciences', 'medicinal-chemistry', 'Medicinal Chemistry', 60),
  ('pharmacy-pharmaceutical-sciences', 'pharmaceutical-technology', 'Pharmaceutical Technology', 70),
  ('biology-biological-sciences', 'botany', 'Botany', 10),
  ('biology-biological-sciences', 'zoology', 'Zoology', 20),
  ('biology-biological-sciences', 'genetics', 'Genetics', 30),
  ('biology-biological-sciences', 'cell-biology', 'Cell Biology', 40),
  ('biology-biological-sciences', 'ecology', 'Ecology', 50),
  ('medical-laboratory-sciences', 'clinical-chemistry', 'Clinical Chemistry', 10),
  ('medical-laboratory-sciences', 'haematology', 'Haematology', 20),
  ('medical-laboratory-sciences', 'histopathology', 'Histopathology', 30),
  ('medical-laboratory-sciences', 'blood-transfusion', 'Blood Transfusion Science', 40),
  ('medical-laboratory-sciences', 'medical-microbiology', 'Medical Microbiology', 50),
  ('biotechnology', 'industrial-biotechnology', 'Industrial Biotechnology', 10),
  ('biotechnology', 'agricultural-biotechnology', 'Agricultural Biotechnology', 20),
  ('biotechnology', 'molecular-biotechnology', 'Molecular Biotechnology', 30),
  ('biomedical-sciences', 'molecular-medicine', 'Molecular Medicine', 10),
  ('biomedical-sciences', 'immunology', 'Immunology', 20),
  ('biomedical-sciences', 'human-physiology', 'Human Physiology', 30),
  ('microbiology', 'bacteriology', 'Bacteriology', 10),
  ('microbiology', 'virology', 'Virology', 20),
  ('microbiology', 'mycology', 'Mycology', 30),
  ('microbiology', 'parasitology', 'Parasitology', 40),
  ('public-health', 'epidemiology', 'Epidemiology', 10),
  ('public-health', 'health-promotion', 'Health Promotion', 20),
  ('public-health', 'environmental-health', 'Environmental Health', 30),
  ('public-health', 'health-policy', 'Health Policy and Management', 40),
  ('environmental-sciences', 'environmental-monitoring', 'Environmental Monitoring', 10),
  ('environmental-sciences', 'conservation', 'Conservation Science', 20),
  ('environmental-sciences', 'environmental-impact-assessment', 'Environmental Impact Assessment', 30),
  ('agricultural-sciences', 'crop-science', 'Crop Science', 10),
  ('agricultural-sciences', 'animal-science', 'Animal Science', 20),
  ('agricultural-sciences', 'soil-science', 'Soil Science', 30),
  ('agricultural-sciences', 'food-science', 'Food Science', 40),
  ('science-education', 'biology-education', 'Biology Education', 10),
  ('science-education', 'chemistry-education', 'Chemistry Education', 20),
  ('science-education', 'laboratory-instruction', 'Laboratory Instruction', 30),
  ('pharmaceutical-business', 'pharmaceutical-distribution', 'Pharmaceutical Distribution', 10),
  ('pharmaceutical-business', 'supply-chain', 'Pharmaceutical Supply Chain', 20),
  ('pharmaceutical-business', 'pharmaceutical-sales', 'Pharmaceutical Sales and Marketing', 30),
  ('regulatory-affairs', 'product-registration', 'Product Registration', 10),
  ('regulatory-affairs', 'quality-assurance', 'Quality Assurance', 20),
  ('regulatory-affairs', 'pharmacovigilance', 'Pharmacovigilance', 30),
  ('regulatory-affairs', 'regulatory-compliance', 'Regulatory Compliance', 40)
) as s(discipline_slug, slug, name, display_order)
  on d.slug = s.discipline_slug
on conflict (discipline_id, slug) do nothing;

insert into public.career_hub_skills (skill_category_id, code, name, display_order)
select c.id, s.code, s.name, s.display_order
from public.career_hub_skill_categories c
join (values
  ('laboratory', 'sample_preparation', 'Sample Preparation', 10),
  ('laboratory', 'microscopy', 'Microscopy', 20),
  ('laboratory', 'spectrophotometry', 'Spectrophotometry', 30),
  ('laboratory', 'chromatography', 'Chromatography', 40),
  ('laboratory', 'aseptic_technique', 'Aseptic Technique', 50),
  ('laboratory', 'culture_techniques', 'Culture Techniques', 60),
  ('laboratory', 'equipment_calibration', 'Equipment Calibration', 70),
  ('clinical', 'specimen_processing', 'Specimen Processing', 10),
  ('clinical', 'diagnostic_testing', 'Diagnostic Testing', 20),
  ('clinical', 'quality_control_testing', 'Laboratory Quality Control', 30),
  ('clinical', 'patient_counselling', 'Patient Counselling', 40),
  ('clinical', 'medicines_dispensing', 'Medicines Dispensing', 50),
  ('research', 'research_design', 'Research Design', 10),
  ('research', 'literature_review', 'Literature Review', 20),
  ('research', 'data_collection', 'Data Collection', 30),
  ('research', 'statistical_analysis', 'Statistical Analysis', 40),
  ('research', 'scientific_writing', 'Scientific Writing', 50),
  ('quality_regulatory', 'gmp', 'Good Manufacturing Practice', 10),
  ('quality_regulatory', 'glp', 'Good Laboratory Practice', 20),
  ('quality_regulatory', 'gcp', 'Good Clinical Practice', 30),
  ('quality_regulatory', 'sop_development', 'SOP Development', 40),
  ('quality_regulatory', 'regulatory_documentation', 'Regulatory Documentation', 50),
  ('business_operations', 'inventory_management', 'Inventory Management', 10),
  ('business_operations', 'procurement', 'Procurement', 20),
  ('business_operations', 'supply_chain_management', 'Supply Chain Management', 30),
  ('business_operations', 'customer_relationship_management', 'Customer Relationship Management', 40),
  ('education_communication', 'science_teaching', 'Science Teaching', 10),
  ('education_communication', 'technical_training', 'Technical Training', 20),
  ('education_communication', 'technical_reporting', 'Technical Reporting', 30),
  ('education_communication', 'stakeholder_communication', 'Stakeholder Communication', 40),
  ('digital', 'spreadsheet_analysis', 'Spreadsheet Analysis', 10),
  ('digital', 'database_management', 'Database Management', 20),
  ('digital', 'statistical_software', 'Statistical Software', 30),
  ('digital', 'electronic_health_records', 'Electronic Health Records', 40),
  ('field_environmental', 'field_sampling', 'Field Sampling', 10),
  ('field_environmental', 'environmental_assessment', 'Environmental Assessment', 20),
  ('field_environmental', 'field_safety', 'Field Safety', 30),
  ('field_environmental', 'geographic_information_systems', 'Geographic Information Systems', 40)
) as s(category_code, code, name, display_order)
  on c.code = s.category_code
on conflict (code) do nothing;

insert into public.career_hub_compensation_policies (
  policy_key,
  version,
  status,
  employment_type_id,
  qualification_level_id,
  benchmark_amount,
  currency_code,
  compensation_period_id,
  benchmark_scope,
  policy_statement,
  effective_from,
  approved_at,
  approved_by
)
select
  'full_time_certificate_baseline',
  1,
  'draft',
  et.id,
  ql.id,
  500000,
  'UGX',
  cp.id,
  'Full-time monthly employment benchmark for certificate-level holders. It is an AliverBiopharm platform benchmark, not a universal salary, salary ceiling, qualification-only pay rule, or statement of statutory minimum wage.',
  'UGX 500,000 per month is the platform starting compensation benchmark for full-time employment at certificate level. Actual compensation should also reflect relevant experience, professional credentials and licences, demonstrated competence, responsibilities, specialisation, and skills. Higher qualifications do not automatically determine a fixed salary.',
  now(),
  null,
  null
from public.career_hub_employment_types et
cross join public.career_hub_qualification_levels ql
cross join public.career_hub_compensation_periods cp
where et.code = 'full_time'
  and ql.code = 'certificate'
  and cp.code = 'monthly'
  and not exists (
    select 1
    from public.career_hub_compensation_policies p
    where p.policy_key = 'full_time_certificate_baseline'
      and p.version = 1
  );



create or replace function public.get_career_hub_taxonomy()
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $function$
  select jsonb_build_object(
    'disciplines', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.display_order, d.name)
      from public.career_hub_disciplines d
      where d.is_active = true
    ), '[]'::jsonb),
    'specialisations', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.display_order, s.name)
      from public.career_hub_specialisations s
      join public.career_hub_disciplines d on d.id = s.discipline_id and d.is_active = true
      where s.is_active = true
    ), '[]'::jsonb),
    'qualification_levels', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.rank_order, q.name)
      from public.career_hub_qualification_levels q
      where q.is_active = true
    ), '[]'::jsonb),
    'qualification_categories', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.display_order, q.name)
      from public.career_hub_qualification_categories q
      where q.is_active = true
    ), '[]'::jsonb),
    'qualifications', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.display_order, q.name)
      from public.career_hub_qualifications q
      where q.is_active = true
    ), '[]'::jsonb),
    'professional_credentials', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.display_order, c.name)
      from public.career_hub_professional_credentials c
      where c.is_active = true
    ), '[]'::jsonb),
    'skill_categories', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.display_order, c.name)
      from public.career_hub_skill_categories c
      where c.is_active = true
    ), '[]'::jsonb),
    'skills', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.display_order, s.name)
      from public.career_hub_skills s
      join public.career_hub_skill_categories c on c.id = s.skill_category_id and c.is_active = true
      where s.is_active = true
    ), '[]'::jsonb),
    'employment_types', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.display_order, e.name)
      from public.career_hub_employment_types e
      where e.is_active = true
    ), '[]'::jsonb),
    'work_arrangements', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.display_order, w.name)
      from public.career_hub_work_arrangements w
      where w.is_active = true
    ), '[]'::jsonb),
    'compensation_periods', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.display_order, p.name)
      from public.career_hub_compensation_periods p
      where p.is_active = true
    ), '[]'::jsonb),
    'currencies', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.code)
      from public.career_hub_currencies c
      where c.is_active = true
    ), '[]'::jsonb),
    'compensation_policies', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.effective_from desc)
      from public.career_hub_compensation_policies p
      where p.status = 'active'
        and p.effective_from <= now()
        and (p.effective_until is null or p.effective_until > now())
    ), '[]'::jsonb)
  );
$function$;

revoke all on function public.get_career_hub_taxonomy() from public, anon, authenticated;
grant execute on function public.get_career_hub_taxonomy() to service_role;

commit;
