import { Metadata } from 'next';
import CampApp from '@/components/camp/CampApp';

export const metadata: Metadata = {
  title: 'Camps',
  robots: { index: false, follow: false },
};

// No data and no session here: a copy of this page is kept on the device to open without internet.
// Everything it shows comes from the camp APIs, which check access.
export default function CampPage() {
  return <CampApp />;
}
