import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Link from 'next/link'
import { LogoutButton } from '@vismay/admin-core'
import { getAdminUser, isConfigured } from '@/lib/adminAuth'
import { isAnyAdmin, roleFor } from '@vismay/content-source/accessRoles'
import AssistantLauncher from '@/components/AssistantLauncher'
import './globals.css'

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Vismay admin',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const configured = isConfigured()
  // Signed in with any role; the links below are narrowed to what the role reaches.
  const user = await getAdminUser()
  const authed = !!user
  const vizmayaAdmin = !!user && roleFor(user.memberships, 'vizmaya-fyi') === 'admin'
  const anyAdmin = !!user && isAnyAdmin(user.memberships)
  const siteUrl = process.env.NEXT_PUBLIC_VIZMAYA_URL || 'https://vizmaya.fyi'

  return (
    <html lang="en" className={`${inter.variable} antialiased`}>
      <body>
        <div className="admin-root h-svh bg-neutral-950 text-neutral-100 flex flex-col overflow-hidden">
          <header data-app-chrome className="shrink-0 flex items-center justify-between gap-3 border-b border-white/10 bg-neutral-950/90 backdrop-blur px-4 py-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
            <div className="flex items-center gap-4 min-w-0">
              <Link href="/" className="font-medium tracking-tight">
                admin
              </Link>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <a
                href={siteUrl}
                target="_blank"
                rel="noreferrer"
                className="text-neutral-400 hover:text-white transition-colors"
              >
                view site
              </a>
              {vizmayaAdmin && (
                <Link
                  href="/vizmaya/ai-models"
                  className="text-neutral-400 hover:text-white transition-colors"
                >
                  AI models
                </Link>
              )}
              {authed && (
                <Link href="/access" className="text-neutral-400 hover:text-white transition-colors">
                  Access
                </Link>
              )}
              {anyAdmin && <AssistantLauncher />}
              {authed && (
                <LogoutButton logoutEndpoint="/api/logout" />
              )}
            </div>
          </header>
          <main className="flex-1 min-h-0 flex flex-col">
            {configured ? children : <NotConfigured />}
          </main>
        </div>
      </body>
    </html>
  )
}

function NotConfigured() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-md text-center space-y-3">
        <h1 className="text-xl font-semibold">Admin not configured</h1>
        <p className="text-neutral-400 text-sm">
          Set <code className="bg-white/10 px-1 py-0.5 rounded">ADMIN_PASSWORD</code>
          {' '}in your environment to enable the editor. Optionally also set{' '}
          <code className="bg-white/10 px-1 py-0.5 rounded">ADMIN_SESSION_SECRET</code>
          {' '}to rotate sessions independently.
        </p>
      </div>
    </div>
  )
}
