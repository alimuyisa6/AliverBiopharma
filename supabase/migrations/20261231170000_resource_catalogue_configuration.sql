create table if not exists public.platform_resource_categories (
  category_key text primary key,
  label text not null,
  presentation_key text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_resource_types (
  resource_key text primary key,
  component_key text not null unique,
  feature_key text,
  label text not null,
  description text not null,
  icon_key text not null,
  route text not null,
  guest_route text not null,
  category_key text not null references public.platform_resource_categories(category_key) on update cascade on delete restrict,
  count_key text not null,
  count_singular_label text not null,
  count_plural_label text not null,
  guest_availability_label text not null default 'Take a look',
  empty_availability_label text not null default 'Nothing published here yet',
  action_label text not null default 'Open',
  display_order integer not null default 0,
  image_url text not null,
  image_alt text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_resource_page_content (
  content_key text not null,
  audience_key text not null check (audience_key in ('all', 'guest', 'general', 'pharmacy')),
  title text not null default '',
  description text not null default '',
  image_url text,
  fallback_image_url text,
  image_alt text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (content_key, audience_key)
);

insert into public.platform_resource_categories (category_key, label, presentation_key, display_order)
values
  ('all', 'All', 'all', 0),
  ('learn', 'Learn', 'learn', 1),
  ('practise', 'Practise', 'practise', 2),
  ('apply', 'Apply', 'apply', 3),
  ('review', 'Review', 'review', 4)
on conflict (category_key) do update set
  label = excluded.label,
  presentation_key = excluded.presentation_key,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.platform_resource_types (
  resource_key, component_key, feature_key, label, description, icon_key, route, guest_route,
  category_key, count_key, count_singular_label, count_plural_label, guest_availability_label, empty_availability_label, action_label, display_order, image_url, image_alt
)
values
  ('notes', 'notes', null, 'Notes', 'Learn with clear explanations, diagrams, and concise summaries.', 'book-open', '/resources/notes', '/resources/preview/notes', 'learn', 'notes', 'note', 'notes', 1, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1455390582262-044cbaa277a9?auto=format&fit=crop&w=900&q=80', 'Student writing and organising study notes'),
  ('flashcards', 'flashcards', 'flashcards', 'Flashcards', 'Recall key facts with quick question-and-answer cards.', 'layer-group', '/resources/flashcards', '/resources/flashcards', 'practise', 'flashcards', 'deck', 'decks', 2, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=80', 'Study cards and stationery arranged for revision'),
  ('pdfs', 'pdfs', null, 'PDF Library', 'Find study guides, reference sheets, and course documents.', 'file-pdf', '/resources/pdfs', '/resources/pdfs', 'learn', 'pdf_resources', 'PDF', 'PDFs', 3, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=900&q=80', 'Printed study documents and reference materials'),
  ('question_bank', 'questionBank', 'quizzes', 'Question Bank', 'Search questions by lesson, concept and difficulty, then build a custom test.', 'search', '/resources/question_bank', '/resources/preview/question_bank', 'practise', 'quiz_questions', 'question', 'questions', 4, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=80', 'Learner working through written study questions'),
  ('quizzes', 'quiz', 'quizzes', 'Question practice', 'Check your understanding with questions matched to your selected programme.', 'clipboard-check', '/resources/quizzes', '/resources/preview/question_bank', 'practise', 'quiz_questions', 'question', 'questions', 5, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=80', 'Students using a laptop for interactive learning'),
  ('past_papers', 'pastPapers', 'past_papers', 'Past Papers', 'Build exam confidence with questions from previous exam papers.', 'file-lines', '/resources/past_papers', '/resources/preview/past_papers', 'apply', 'past_papers', 'paper', 'papers', 6, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=80', 'Exam preparation papers and written practice'),
  ('recall', 'recall', 'recall', 'Recall', 'Revisit key ideas at spaced intervals to strengthen long-term recall.', 'brain', '/resources/recall', '/resources/recall', 'review', 'recall_questions_bank', 'recall question', 'recall questions', 7, 'Nothing published here yet', 'Nothing published here yet', 'Open', 'https://images.unsplash.com/photo-1432958576632-8a39f6b97dc7?auto=format&fit=crop&w=900&q=80', 'Student reviewing learning materials')
on conflict (resource_key) do update set
  component_key = excluded.component_key,
  feature_key = excluded.feature_key,
  label = excluded.label,
  description = excluded.description,
  icon_key = excluded.icon_key,
  route = excluded.route,
  guest_route = excluded.guest_route,
  category_key = excluded.category_key,
  count_key = excluded.count_key,
  count_singular_label = excluded.count_singular_label,
  count_plural_label = excluded.count_plural_label,
  guest_availability_label = excluded.guest_availability_label,
  empty_availability_label = excluded.empty_availability_label,
  action_label = excluded.action_label,
  display_order = excluded.display_order,
  image_url = excluded.image_url,
  image_alt = excluded.image_alt,
  is_active = true,
  updated_at = now();

insert into public.platform_resource_page_content (
  content_key, audience_key, title, description, image_url, fallback_image_url, image_alt, display_order
)
values
  ('hero', 'guest', 'What would you like to work on?', 'Have a look at the study tools. Create an account to follow your learning pathway and open materials for your class or programme.', null, null, null, 1),
  ('hero', 'general', 'What would you like to work on?', 'Build your Biology knowledge, practise with questions and see which topics deserve another look.', null, null, null, 1),
  ('hero', 'pharmacy', 'What would you like to work on?', 'Study pharmaceutical science, practise what you have learned and see which ideas need another look.', null, null, null, 1),
  ('curriculum', 'general', 'Find your place in the curriculum', 'Choose a topic to see the lessons and materials available.', null, null, null, 2),
  ('curriculum', 'pharmacy', 'Find your place in the curriculum', 'Choose a course unit to see the lessons and materials available.', null, null, null, 2),
  ('grid', 'all', 'Choose how you want to study', 'Read · Practise · Review', null, null, null, 3),
  ('empty', 'all', 'Nothing matches that search', 'Try a different search or choose another category.', null, null, null, 4),
  ('loading', 'all', 'Checking availability…', '', null, null, null, 5),
  ('guest_count', 'all', 'learning tools to explore', '', null, null, null, 6),
  ('member_count', 'all', 'resource types available', '', null, null, null, 7),
  ('guest_availability', 'all', 'Take a look', '', null, null, null, 8),
  ('empty_availability', 'all', 'Nothing published here yet', '', null, null, null, 9),
  ('filter_label', 'all', 'Filter resources', '', null, null, null, 10),
  ('search_placeholder', 'all', 'Search resources…', '', null, null, null, 11),
  ('grid_eyebrow', 'all', 'Read · Practise · Review', '', null, null, null, 12),
  ('grid_count_singular', 'all', 'resource', '', null, null, null, 13),
  ('grid_count_plural', 'all', 'resources', '', null, null, null, 14),
  ('curriculum_action', 'all', 'View your curriculum', '', null, null, null, 15),
  ('clear_filters', 'all', 'Clear search and filters', '', null, null, null, 16),
  ('hero_image', 'all', '', '', 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1400&q=85', 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1400&q=85', 'Students studying together with books and digital learning tools', 5)
on conflict (content_key, audience_key) do update set
  title = excluded.title,
  description = excluded.description,
  image_url = excluded.image_url,
  fallback_image_url = excluded.fallback_image_url,
  image_alt = excluded.image_alt,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

alter table public.platform_resource_categories enable row level security;
alter table public.platform_resource_types enable row level security;
alter table public.platform_resource_page_content enable row level security;

revoke all on public.platform_resource_categories from anon, authenticated;
revoke all on public.platform_resource_types from anon, authenticated;
revoke all on public.platform_resource_page_content from anon, authenticated;

grant all on public.platform_resource_categories to service_role;
grant all on public.platform_resource_types to service_role;
grant all on public.platform_resource_page_content to service_role;
