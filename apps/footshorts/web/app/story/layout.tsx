import type { Metadata } from 'next';
import { AuthGate } from '@/components/AuthGate';

// Signed-in only: a crawler gets a sign-in box, so keep the page out of the
// index but follow its links.
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function StoryLayout({ children }: { children: React.ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
