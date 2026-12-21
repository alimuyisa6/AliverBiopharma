import Icon from '../Icon/Icon';

const DEFAULT_LABELS = {
  checking: 'Checking your answer',
  correct: 'Correct answer',
  wrong: 'Incorrect answer',
};

export default function QuizAnswerLoader({ status = 'checking', size = 100, labels }) {
  const iconName = status === 'correct' ? 'success' : status === 'wrong' ? 'failure' : 'loading';
  return (
    <Icon
      name={iconName}
      size={size}
      strokeWidth={2.2}
      className={status === 'checking' ? 'animate-spin text-primary-700' : status === 'correct' ? 'text-success' : 'text-danger'}
      role="img"
      aria-label={labels?.[status] || DEFAULT_LABELS[status] || DEFAULT_LABELS.checking}
    />
  );
}
