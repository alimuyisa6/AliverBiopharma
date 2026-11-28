 /* features/classroom/ClassroomTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { useLevelFilter } from '../../hooks/useLevelFilter';
import { SectionTeaser } from '../home/SectionTeaser';

export default function ClassroomTeaser() {
  const navigate = useNavigate();
  const { displayName, class_name } = useLevelFilter();
  const pharmacy = /pharmacy|pharmaceut/i.test(displayName || "");
  return (
    <SectionTeaser
      title={pharmacy ? "Join a Pharmacy learning room" : displayName ? "Join a Biology learning room" : "Find a live learning room"}
      intro={`Meet tutors and learners for live ${pharmacy ? "course-unit discussions, medicine-related questions and applied learning" : displayName ? "topic discussions, questions and class-focused revision" : "study discussions and collaborative sessions"}${class_name ? ` for ${class_name}` : ""}.`}
      illustrationType="collaboration"
      ctaLabel="Find a live room"
      onCtaClick={() => navigate('/classroom')}
      imageSide="left"
      backgroundTone="primary"
    />
  );
}
