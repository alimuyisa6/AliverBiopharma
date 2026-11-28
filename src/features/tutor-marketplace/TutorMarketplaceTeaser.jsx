/* features/tutor-marketplace/TutorMarketplaceTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { SectionTeaser } from '../home/SectionTeaser';

export default function TutorMarketplaceTeaser({ activeLevelName = "", activeGroupName = "" }) {
  const navigate = useNavigate();
  const displayName = activeLevelName;
  const className = activeGroupName;
  const pharmacy = /pharmacy|pharmaceut/i.test(`${displayName} ${className}`);

  return (
    <SectionTeaser
      title={pharmacy ? "Find a Pharmacy tutor" : displayName ? "Find a Biology tutor" : "Find a tutor"}
      intro={`Connect with tutors relevant to your ${pharmacy ? "Pharmacy programme and course units" : displayName ? "Biology level and topics" : "learning needs"}${className ? ` · ${className}` : ""}, subject needs and availability.`}
      illustrationType="tutor"
      ctaLabel="Find your tutor"
      onCtaClick={() => navigate('/tutors')}
      imageSide="right"
      backgroundTone="secondary"
    />
  );
}
