# Country-specific Biology and Pharmacy curriculum architecture

## Current product scope

AliverBiopharm currently develops two curriculum families only:

1. Biology.
2. Pharmacy.

Do not add Primary Science Foundations, Chemistry, Physics or other curriculum sections. Do not create general primary-school curriculum records. Additional sections may be introduced only when the product owner directs.

Biology and Pharmacy remain separate pathways with their own authorities, qualifications, source documents, curriculum versions, academic structures, content and verification rules.

## Authority and source provenance

- Use the relevant national school curriculum authority for Biology.
- Use the relevant higher-education accreditation and professional regulatory authorities for Pharmacy.
- Record official source documents, document type, language, version, publication/effective dates, retrieval/verification status and checksum.
- A catalogue can cite multiple sources, such as a syllabus, assessment guideline, teacher guide, accreditation standard and professional requirement.
- A URL alone does not verify a source. The document must be reviewed and its provenance recorded.

## Catalogue identity and versions

A `curriculum_catalogs` row represents one country + authority + qualification/programme level + subject + version. Preserve distinct programmes and versions.

Use `curriculum_catalog_groups` to map a catalogue to Aliver programme groups. Store the local year/level, stage, academic period, sequence and qualification metadata. Never assume that matching labels across countries represent equivalent curricula.

Keep previous versions for history and mark them superseded when an official replacement is confirmed. Never silently overwrite a syllabus or merge old and new versions.

## Biology programme structure

For Uganda, keep each supplied NCDC Biology programme distinct:

- Revised Lower Secondary Biology (Senior 1–4).
- AEP Biology (Lower Secondary Levels 1–2).
- Advanced Secondary Biology (Senior 5–6).
- Advanced Secondary assessment guidance linked to the applicable S5–S6 syllabus version.

Do not merge AEP levels into the ordinary Senior 1–4 pathway. Do not treat the 2019 Lower Secondary syllabus as current where the supplied 2023 revision supersedes it. Confirm implementation/effective status before activating the revised catalogue.

Preserve the source hierarchy exactly where present: programme, year/level, term, theme, topic, subtopic, competency, learning outcome, suggested activity and assessment. Preserve periods and topic order as published.

## Pharmacy programme structure

Pharmacy is not part of NCDC school Biology. Build separate catalogues for each qualification actually recognised and offered in the country.

For Uganda, the supplied source set includes:
- Teacher's Guide for Diploma in Pharmacy (2016), structured as a three-year programme with semesters, module codes, module units, learning outcomes, preparatory activities, learning-working assignments, subtopics, content outlines, suggested teaching/learning methods, assessment and resources.
- NCHE Minimum Standards for Bachelor of Pharmacy and Pharmaceutical Science Education (2019), which sets degree-level minimum course and professional training expectations.

Do not combine the Diploma module structure with the Bachelor minimum-standards course matrix. Do not invent a semester plan for a degree standard that does not provide one. Confirm current programme approval, qualification status, professional regulator requirements, placement requirements and any later revisions before activation.

## Syllabus hierarchy and teaching flow

Reuse `curriculum_units` as the hierarchical node store. Use parent-child relationships to represent the actual source structure. Do not force terms, semesters, themes or modules where the source does not specify them.

Use `curriculum_period_allocations` for documented term/semester allocations. Distinguish teaching, assessment, practical and revision allocations only where the source supports that distinction.

Use the Aliver learning experience to make source content easier to learn without changing its curriculum meaning or order. A topic may be presented through:
1. Topic orientation and why it matters.
2. Prerequisite knowledge.
3. Official competency and learning outcomes.
4. Concepts taught in a clear sequence.
5. Original explanations, examples and diagrams.
6. Source-aligned practical or applied activity where present.
7. Relevant real-life application.
8. Formative checks and source-aligned assessment.
9. Recap, retrieval practice and remediation.
10. Completion and progression to the next source node.

These are presentation steps, not additional official syllabus requirements. Omit steps that do not apply. Mark Aliver-created enrichment as supplementary. Never invent official learning outcomes, practicals or assessment rules.

## Original writing standard

Follow the source's structure, order, academic scope and depth, but write learner-facing explanations in original language.

- Do not copy and paste source paragraphs.
- Use simple, direct, natural language.
- Retain scientific and professional accuracy.
- Preserve essential technical terms where they are necessary.
- Explain unfamiliar terms in plain language.
- Do not omit, rearrange or invent syllabus requirements.
- Retain internal source references so reviewers can compare Aliver content with the source.

## Learning outcomes, practical work and assessment

- `curriculum_unit_outcomes`: source-linked competencies and learning outcomes.
- `curriculum_practical_activities`: source-supported purpose, materials, procedure, expected observations and safety requirements.
- `curriculum_assessment_requirements`: source-linked assessment type, requirement, weighting and duration.
- `curriculum_unit_blocks`: learner-facing explanations, examples, diagrams and media. This is the presentation/content mechanism, not proof of syllabus completeness.

Keep official assessment guidance separate from Aliver-created practice questions. Label practice content clearly.

## Verification workflow

Each catalogue follows:
1. discovered — programme and authority identified;
2. sourced — official documents retrieved and provenance recorded;
3. structured — complete hierarchy and mappings extracted;
4. authored — original learner-facing content created against the mapped source;
5. reviewed — source sequence, outcomes, practicals, assessment and authored content checked;
6. verified — evidence-based coverage complete, with named verifier and timestamp;
7. superseded — replaced by a later official version.

A catalogue must not be marked verified unless all required source items are represented and reviewed. Do not inflate coverage percentages. Do not activate incomplete programmes.

## Global coverage

The schema supports countries with different authorities, qualification systems, languages and academic calendars. Build Biology and Pharmacy country catalogues independently. A country's Biology status does not establish its Pharmacy status, or vice versa. International frameworks may help compare structures but do not replace national curricula, accreditation or professional regulation.

## Existing data migration and learner history

- Audit existing curriculum units and retain IDs where they are referenced by learner progress.
- Map existing units to country, authority, qualification and version only after source review.
- Do not duplicate a topic merely because a new version exists; use explicit version relationships where equivalence is established.
- Do not delete learner history when a syllabus changes.
- Do not activate incomplete or unsupported country mappings.

## Access control

Every learner profile stores an explicit curriculum assignment: selected country, exact active catalogue version, Aliver level, mapped curriculum group and selected study unit. The catalogue ID is not inferred from a display label or a global track name. A group must resolve to exactly one active catalogue version for the selected country before it can be assigned. If a group is mapped to multiple active versions, the option is withheld until the version is resolved.

Legacy profiles without a country or exact catalogue assignment are not silently assigned one. The learner must confirm their country and complete a valid setup; existing progress remains associated with its existing content IDs.

Authoritative curriculum metadata remains backend-managed. Browser clients must not write curriculum authorities, source provenance, official outcomes, practical requirements, assessment requirements or verification decisions. API handlers must authorize and validate privileged operations server-side. Curriculum availability, country mapping, qualification eligibility and completion must never be decided by frontend logic.
