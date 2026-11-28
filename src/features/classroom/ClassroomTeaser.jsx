 /* features/classroom/ClassroomTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { SectionTeaser } from '../home/SectionTeaser';

export default function ClassroomTeaser({ activeLevelName = "", activeGroupName = "" }) {
  const navigate = useNavigate();
  const displayName = activeLevelName;
  const className = activeGroupName;
  const pharmacy = /pharmacy|pharmaceut/i.test(`${displayName} ${className}`);
  return (
    <SectionTeaser
      title={pharmacy ? "Join a Pharmacy learning room" : displayName ? "Join a Biology learning room" : "Find a live learning room"}
      intro={`Meet tutors and learners for live ${pharmacy ? "course-unit discussions, medicine-related questions and applied learning" : displayName ? "topic discussions, questions and class-focused revision" : "study discussions and collaborative sessions"}${className ? ` for ${className}` : ""}.`}
      illustrationType="collaboration"
      ctaLabel="Find a live room"
      onCtaClick={() => navigate('/classroom')}
      imageSide="left"
      backgroundTone="primary"
    />
  );
}
