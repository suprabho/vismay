import Link from 'next/link';

export default function MatchNotFound() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-center">
      <h1 className="text-base text-text">Match not found</h1>
      <Link href="/feed" className="mt-3 inline-block text-sm text-accent">
        Back to the feed
      </Link>
    </main>
  );
}
