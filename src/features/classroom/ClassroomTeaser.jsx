 /* features/classroom/ClassroomTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { SectionTeaser } from '../home/SectionTeaser';

export default function ClassroomTeaser({ activeLevelName = "", activeGroupName = "" }) {
  const navigate = useNavigate();
  const displayName = activeLevelName;
  const className = activeGroupName;
  const scope = `${displayName} ${className}`;
  const pharmacy = /pharmacy|pharmaceut/i.test(scope);
  const aLevel = /a[ -]?level|advanced level|form 5|form 6/i.test(scope);
  const programmeLabel = pharmacy ? "Pharmacy" : aLevel ? "A-Level Biology" : displayName ? "O-Level Biology" : "live learning";
  return (
    <SectionTeaser
      title={displayName || className ? `Join ${aLevel ? "an A-Level Biology" : pharmacy ? "a Pharmacy" : "an O-Level Biology"} learning room` : "Find a live learning room"}
      intro={`Meet tutors and learners for live ${pharmacy ? "course-unit discussions, medicine-related questions and applied learning" : displayName ? "topic discussions, questions and class-focused revision" : "study discussions and collaborative sessions"}${className ? ` for ${className}` : ""}.`}
      illustrationType="collaboration"
      ctaLabel="Find a live room"
      onCtaClick={() => navigate('/classroom')}
      imageSide="left"
      backgroundTone="primary"
    />
  );
}
