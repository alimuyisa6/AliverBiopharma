# Country-specific curriculum architecture

## Purpose

Provide one normalized, version-aware model for country-specific Biology and Pharmacy curricula. National authorities remain authoritative; international frameworks are comparison aids only. A country is never marked complete because another country's syllabus was copied or because a learning note exists.

## Authority and source provenance

- `curriculum_authorities` identifies national curriculum bodies, examination authorities, higher-education/accreditation bodies and professional regulators.
- `curriculum_source_documents` records the official source, document type, language, version, publication/effective dates, retrieval/verification status and checksum.
- A catalogue can cite multiple sources, including a framework, syllabus, assessment guideline and teacher guide.
- A source is not verified merely because its URL exists. Review the document itself and record who verified it and when.

## Catalogue identity and versions

A `curriculum_catalogs` row represents one country + authority + qualification level + subject + version. Its existing uniqueness constraint preserves separate authorities and versions. The added language, education-structure and qualification metadata fields capture local context without imposing a universal grade system.

Use `curriculum_catalog_groups` to map a catalogue to Aliver programme groups. The added stage/year/order/period metadata records the national structure. Never assume that the same group ID or grade label means the same curriculum in another country.

Keep a prior catalogue version as superseded or archived; do not overwrite syllabus history. A new version gets a new catalogue row and explicit group/unit mappings.

## Syllabus hierarchy

Reuse `curriculum_units` as the hierarchical node store. Supported node types include unit, theme, module, topic, subtopic, lesson, concept and sub-course unit. Use parent-child relationships to represent the actual source structure. Do not force terms/semesters where the official syllabus does not specify them.

Use `curriculum_period_allocations` for documented term/semester period allocation and distinguish teaching, assessment, practical and revision allocations. Link each allocation to its catalogue-group mapping and unit.

## Learning outcomes, practical work and assessment

- `curriculum_unit_outcomes`: source-linked learning outcomes, competencies, knowledge, skills and attitudes.
- `curriculum_practical_activities`: purpose, materials, ordered procedure, expected observations and safety requirements.
- `curriculum_assessment_requirements`: assessment type, prescribed requirement, weighting and duration.
- Existing `curriculum_unit_blocks` remains the presentation/content-block mechanism for notes and media. It is not the authority for syllabus completeness.

## Verification workflow

Each catalogue has one `curriculum_catalog_verification` record:
1. discovered — authority/catalogue identified;
2. sourced — official source documents retrieved and provenance recorded;
3. structured — classes, syllabus nodes and mappings extracted;
4. reviewed — structure, outcomes, practicals and assessment reviewed;
5. verified — coverage and all review gates complete, with named verifier and timestamp;
6. superseded — replaced by a later official version.

The database check prevents a catalogue being marked verified unless coverage is 100%, all four review gates are true, and verifier/timestamp are present. Operational review must also confirm every official syllabus item is represented; percentages must be evidence-based, not manually inflated.

## Instructional sequence in Aliver

Each topic should render the following ordered learning journey where relevant:
1. Topic orientation and relevance.
2. Prerequisite knowledge.
3. Official learning outcomes.
4. Concept teaching in a coherent progression.
5. Scientific diagrams and labelled models.
6. Practical investigation or applied activity.
7. Contextual application using appropriate local examples.
8. Formative and syllabus-aligned assessment.
9. Retrieval practice and revision.
10. Completion and progress recording.

These are Aliver instructional steps, not replacements for national teaching prescriptions. Omit a step only when it is genuinely not applicable; do not fabricate practicals or assessment requirements.

## Uganda reference implementation

For Uganda Biology, use NCDC as the school curriculum authority:
- P1–P3: relevant biological foundations inside thematic learning, not an invented standalone Biology subject.
- P4–P7: biological concepts within the relevant Integrated Science curriculum.
- S1–S4: revised Lower Secondary Biology syllabus, including official sequence, term planner, learning outcomes and practical work.
- S5–S6: current Advanced Secondary Biology syllabus and its assessment guidelines, kept separate from O-Level.
- Preserve document title, source URL, publication/effective date, version and language for each official document.

For Pharmacy, use Uganda's relevant higher-education accreditation and professional regulatory authorities. Do not place tertiary pharmacy qualifications under NCDC school Biology. Recognized qualifications, practical training, internship and professional requirements must be verified against the appropriate official sources before activation.

## Global coverage

The schema supports countries with multiple curriculum boards, federal/state authorities, multiple official languages, differing school year structures and distinct pharmacy qualification routes. Coverage is incremental. A country's catalogue is selectable only when its catalogue and group mappings are active; completeness is represented separately by verification status. Do not activate incomplete catalogues.

## Existing data migration

- Audit existing `curriculum_units` and retain IDs to preserve references and learner progress.
- Map existing units to a country/authority/version only after source review.
- Do not duplicate a topic solely because a new curriculum version exists; use explicit cross-version relationships/mappings where equivalence is verified.
- Do not delete or rewrite learner history when a syllabus changes.
- Keep current catalogue mappings unchanged until each replacement has been checked end-to-end.

## Access control

The new metadata tables have RLS enabled and no client-facing policies. Browser clients must not write or read authoritative curriculum metadata directly. API handlers use the server-side Supabase service role after authorization and validation. Never move curriculum eligibility, catalogue activation, or verification decisions into frontend code.
