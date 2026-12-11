/* features/tutor-marketplace/TutorMarketplaceTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { SectionTeaser } from '../home/SectionTeaser';

export default function TutorMarketplaceTeaser({ activeLevelName = "", activeGroupName = "" }) {
  const navigate = useNavigate();
  const displayName = activeLevelName;
  const className = activeGroupName;
  const scope = `${displayName} ${className}`;
  const pharmacy = /pharmacy|pharmaceut/i.test(scope);
  const aLevel = /a[ -]?level|advanced level|form 5|form 6/i.test(scope);


  return (
    <SectionTeaser
      title={displayName || className ? `Find ${aLevel ? "an A-Level Biology" : pharmacy ? "a Pharmacy" : "an O-Level Biology"} tutor` : "Find a tutor"}
      intro={`Connect with tutors who understand your ${pharmacy ? "Pharmacy programme and course units" : displayName ? "Biology level and topics" : "learning needs"}${className ? ` (${className})` : ""} and can support your learning goals.`}
      illustrationType="tutor"
      ctaLabel="Find your tutor"
      onCtaClick={() => navigate('/tutors')}
      imageSide="right"
      backgroundTone="secondary"
    />
  );
}
