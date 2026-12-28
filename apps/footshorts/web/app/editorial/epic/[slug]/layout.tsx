import type { Metadata } from 'next';
import { AuthGate } from '@/components/AuthGate';

// Signed-in only: a crawler gets a sign-in box, so keep the page out of the
// index but follow its links.
export const metadata: Metadata = { robots: { index: false, follow: true } };

// Epic landing is native (unlike the story reader, which iframes vizmaya.fyi).
// Same chrome-less treatment so the landing can use the full viewport.
export default function EditorialEpicLayout({ children }: { children: React.ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
