/* features/tutor-marketplace/TutorMarketplaceTeaser.jsx */
import { useNavigate } from 'react-router-dom';
import { useLevelFilter } from '../../hooks/useLevelFilter';
import { SectionTeaser } from '../home/SectionTeaser';

export default function TutorMarketplaceTeaser() {
  const navigate = useNavigate();
  const { displayName, class_name } = useLevelFilter();
  const pharmacy = /pharmacy|pharmaceut/i.test(displayName || "");

  return (
    <SectionTeaser
      title={pharmacy ? "Find a Pharmacy tutor" : displayName ? "Find a Biology tutor" : "Find a tutor"}
      intro={`Connect with tutors relevant to your ${pharmacy ? "Pharmacy programme and course units" : displayName ? "Biology level and topics" : "learning needs"}${class_name ? ` · ${class_name}` : ""}, subject needs and availability.`}
      illustrationType="tutor"
      ctaLabel="Find your tutor"
      onCtaClick={() => navigate('/tutors')}
      imageSide="right"
      backgroundTone="secondary"
    />
  );
}
