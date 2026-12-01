export const RESOURCE_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'learn', label: 'Learn' },
  { key: 'practise', label: 'Practise' },
  { key: 'apply', label: 'Apply' },
  { key: 'review', label: 'Review' }
];

export const RESOURCE_REGISTRY = [
  {
    key: 'notes',
    componentKey: 'notes',
    label: 'Notes',
    description: 'Learn with clear explanations, diagrams, and concise summaries.',
    icon: 'book-open',
    route: '/resources/notes',
    category: 'learn',
    countKey: 'notes',
    countLabels: ['note', 'notes']
  },
  {
    key: 'flashcards',
    componentKey: 'flashcards',
    feature: 'flashcards',
    label: 'Flashcards',
    description: 'Recall key facts with quick question-and-answer cards.',
    icon: 'layer-group',
    route: '/resources/flashcards',
    category: 'practise',
    countKey: 'flashcards',
    countLabels: ['deck', 'decks']
  },
  {
    key: 'pdfs',
    componentKey: 'pdfs',
    label: 'PDF Library',
    description: 'Find study guides, reference sheets, and course documents.',
    icon: 'file-pdf',
    route: '/resources/pdfs',
    category: 'learn',
    countKey: 'pdf_resources',
    countLabels: ['PDF', 'PDFs']
  },
  {
    key: 'question_bank',
    componentKey: 'questionBank',
    feature: 'quizzes',
    label: 'Question Bank',
    description: 'Search questions by lesson, concept and difficulty, then build a custom test.',
    icon: 'search',
    route: '/resources/question_bank',
    category: 'practise',
    countKey: 'quiz_questions',
    countLabels: ['question', 'questions']
  },
  {
    key: 'quizzes',
    componentKey: 'quiz',
    feature: 'quizzes',
    label: 'Question practice',
    description: 'Check your understanding with questions matched to your selected programme.',
    icon: 'clipboard-check',
    route: '/resources/quizzes',
    category: 'practise',
    countKey: 'quiz_questions',
    countLabels: ['question', 'questions']
  },
  {
    key: 'past_papers',
    componentKey: 'pastPapers',
    feature: 'past_papers',
    label: 'Past Papers',
    description: 'Build exam confidence with questions from previous exam papers.',
    icon: 'file-lines',
    route: '/resources/past_papers',
    category: 'apply',
    countKey: 'past_papers',
    countLabels: ['paper', 'papers']
  },
  {
    key: 'recall',
    componentKey: 'recall',
    feature: 'recall',
    label: 'Recall',
    description: 'Revisit key ideas at spaced intervals to strengthen long-term recall.',
    icon: 'brain',
    route: '/resources/recall',
    category: 'review',
    countKey: 'recall_questions_bank',
    countLabels: ['recall question', 'recall questions']
  }
];

export const RESOURCE_CATEGORY_PRESENTATION = {
  learn: {
    badge: 'bg-primary-50 text-primary-800',
    icon: 'bg-primary-50 text-primary-700'
  },
  practise: {
    badge: 'bg-secondary-50 text-secondary-800',
    icon: 'bg-secondary-50 text-secondary-700'
  },
  apply: {
    badge: 'bg-emerald-50 text-emerald-800',
    icon: 'bg-emerald-50 text-emerald-700'
  },
  review: {
    badge: 'bg-primary-50 text-primary-800',
    icon: 'bg-primary-50 text-primary-700'
  }
};

export function getResourceCount(resource, counts = {}) {
  return Number(counts[resource.countKey] || 0);
}

export function getResourceCountLabel(resource, count) {
  return resource.countLabels[count === 1 ? 0 : 1];
}

export function getAvailableResourceTypes(counts = {}) {
  return RESOURCE_REGISTRY.filter((resource) => getResourceCount(resource, counts) > 0);
}

export function filterResourceRegistry({ category = 'all', query = '' } = {}) {
  const normalizedQuery = query.trim().toLowerCase();

  return RESOURCE_REGISTRY.filter((resource) => {
    const matchesCategory = category === 'all' || resource.category === category;
    const matchesQuery = !normalizedQuery
      || resource.label.toLowerCase().includes(normalizedQuery)
      || resource.description.toLowerCase().includes(normalizedQuery);

    return matchesCategory && matchesQuery;
  });
}
