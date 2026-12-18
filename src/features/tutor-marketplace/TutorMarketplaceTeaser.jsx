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
      intro={`Find a tutor who knows your ${pharmacy ? "Pharmacy course" : displayName ? "Biology level" : "subject"}${className ? ` (${className})` : ""}.`}
      illustrationType="tutor"
      ctaLabel="Find your tutor"
      onCtaClick={() => navigate('/tutors')}
      imageSide="right"
      backgroundTone="secondary"
    />
  );
}
