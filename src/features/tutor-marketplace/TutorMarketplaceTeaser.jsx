/* features/tutor-marketplace/TutorMarketplaceTeaser.jsx */
import { useNavigate } from 'react-router-dom';\nimport { useLevelFilter } from '../../hooks/useLevelFilter';
import { SectionTeaser } from '../home/SectionTeaser';

export default function TutorMarketplaceTeaser() {
  const navigate = useNavigate();\n  const { displayName, class_name } = useLevelFilter();\n  const pharmacy = /pharmacy|pharmaceut/i.test(displayName || "");

  return (
    <SectionTeaser
      title="Find your tutor"
      intro="Search qualified tutors by subject, level and availability, and connect directly for one-to-one help."
      illustrationType="tutor"
      ctaLabel="Find your tutor"
      onCtaClick={() => navigate('/tutors')}
      imageSide="right"
      backgroundTone="secondary"
    />
  );
}
