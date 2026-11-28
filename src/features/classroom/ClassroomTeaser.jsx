 /* features/classroom/ClassroomTeaser.jsx */
import { useNavigate } from 'react-router-dom';\nimport { useLevelFilter } from '../../hooks/useLevelFilter';
import { SectionTeaser } from '../home/SectionTeaser';

export default function ClassroomTeaser() {
  const navigate = useNavigate();\n  const { displayName, class_name } = useLevelFilter();\n  const pharmacy = /pharmacy|pharmaceut/i.test(displayName || "");
  return (
    <SectionTeaser
      title="Find a live room"
      intro="Step into live sessions with verified tutors — ask, discuss, and learn in real time."
      illustrationType="collaboration"
      ctaLabel="Find a live room"
      onCtaClick={() => navigate('/classroom')}
      imageSide="left"
      backgroundTone="primary"
    />
  );
}
