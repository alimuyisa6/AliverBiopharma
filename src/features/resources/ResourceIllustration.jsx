import Icon from '../../components/Icon/Icon';

const RESOURCE_ICON_NAMES = Object.freeze({
  notes: 'document',
  flashcards: 'layers',
  pdfs: 'document',
  quizzes: 'clipboardCheck',
  past_papers: 'fileDown',
  recall: 'brain',
  'live-room': 'video'
});

export default function ResourceIllustration({ type }) {
  return <Icon name={RESOURCE_ICON_NAMES[type] || 'add'} size={24} className="h-6 w-6 shrink-0 text-primary-700" />;
}
