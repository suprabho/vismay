'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Key, Plus, Trash, UserPlus, Warning, X } from '@phosphor-icons/react'
import {
  ACCESS_ROLES,
  ALL_APPS,
  ROLE_LABELS,
  ROLE_SUMMARIES,
  type AccessRole,
  type Memberships,
} from '@vismay/content-source/accessRoles'

interface Me {
  id: string | null
  email: string | null
  memberships: Memberships
  isSuperAdmin: boolean
  source: 'members' | 'allowlist' | 'legacy'
}

interface Member {
  userId: string
  email: string | null
  memberships: Memberships
}

interface TokenRecord {
  id: string
  name: string
  prefix: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

interface Props {
  me: Me
  /** The apps this person can grant roles in. */
  apps: Array<{ slug: string; name: string }>
  appNames: Record<string, string>
  canManage: boolean
}

const ROLE_TONE: Record<AccessRole, string> = {
  admin: 'border-amber-400/40 text-amber-200 bg-amber-400/10',
  publisher: 'border-sky-400/40 text-sky-200 bg-sky-400/10',
  editor: 'border-emerald-400/40 text-emerald-200 bg-emerald-400/10',
}

const INPUT =
  'bg-neutral-900 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-white/30'
const BUTTON =
  'inline-flex items-center gap-1.5 text-sm px-3 py-1.5 border border-white/10 rounded-lg text-neutral-200 hover:text-white hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed'

async function readError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  return body.error ?? `request failed (${res.status})`
}

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'never'
}

export default function AccessClient({ me, apps, appNames, canManage }: Props) {
  const appLabel = useCallback(
    (slug: string) => (slug === ALL_APPS ? 'All apps' : (appNames[slug] ?? slug)),
    [appNames],
  )
  const myRoles = Object.entries(me.memberships).sort(([a], [b]) => a.localeCompare(b))

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl p-6 space-y-10">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold">Access</h1>
          <p className="text-sm text-neutral-400">
            {me.email ? (
              <>
                Signed in as <span className="text-neutral-200">{me.email}</span>.
              </>
            ) : (
              'Signed in with the shared password.'
            )}
          </p>
          {me.source !== 'legacy' && (
            <ul className="flex flex-wrap gap-2 pt-2">
              {myRoles.map(([app, role]) => (
                <li key={app} className={`text-xs px-2 py-1 rounded-md border ${ROLE_TONE[role]}`}>
                  {appLabel(app)} · {ROLE_LABELS[role]}
                </li>
              ))}
            </ul>
          )}
        </header>

        {me.source === 'allowlist' && (
          <div className="flex gap-3 text-sm border border-amber-400/30 bg-amber-400/5 rounded-lg px-4 py-3 text-amber-100">
            <Warning size={18} className="shrink-0 mt-0.5" />
            <p>
              Nobody has been given a role yet, so admin is still open to everyone on the{' '}
              <code className="bg-white/10 px-1 rounded">ADMIN_ALLOWED_EMAILS</code> list, each as a full admin. Adding
              the first person below switches admin over to roles: you become a super admin, and from then on only
              people listed here get in. Add everyone who needs access before you tell them.
            </p>
          </div>
        )}
        {me.source === 'legacy' && (
          <div className="flex gap-3 text-sm border border-white/10 bg-white/5 rounded-lg px-4 py-3 text-neutral-300">
            <Warning size={18} className="shrink-0 mt-0.5" />
            <p>
              This deployment signs in with one shared password, so there are no people to give roles to and no
              personal tokens. Both need Supabase auth configured.
            </p>
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-500">Roles</h2>
          <dl className="grid gap-2 sm:grid-cols-3">
            {ACCESS_ROLES.map((role) => (
              <div key={role} className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <dt className={`inline-block text-xs px-2 py-0.5 rounded-md border ${ROLE_TONE[role]}`}>
                  {ROLE_LABELS[role]}
                </dt>
                <dd className="text-sm text-neutral-400 mt-2">{ROLE_SUMMARIES[role]}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-neutral-500">
            A role is per app. An admin of all apps is a super admin: they also manage this page, the AI models and
            MCP sign-in.
          </p>
        </section>

        {me.id && <Tokens disabled={me.source === 'allowlist'} />}
        {canManage && me.id && <People me={me} apps={apps} appLabel={appLabel} />}
      </div>
    </div>
  )
}

function Tokens({ disabled }: { disabled: boolean }) {
  const [tokens, setTokens] = useState<TokenRecord[] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)
  const [copied, setCopied] = useState(false)

  // Bumped to read the list again after a change.
  const [version, setVersion] = useState(0)
  const load = () => setVersion((v) => v + 1)

  useEffect(() => {
    let alive = true
    fetch('/api/access/tokens').then(async (res) => {
      if (!alive) return
      if (!res.ok) return setError(await readError(res))
      setTokens(((await res.json()) as { tokens: TokenRecord[] }).tokens)
    })
    return () => {
      alive = false
    }
  }, [version])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await fetch('/api/access/tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    setBusy(false)
    if (!res.ok) return setError(await readError(res))
    const body = (await res.json()) as { token: string; record: TokenRecord }
    setFresh({ name: body.record.name, token: body.token })
    setCopied(false)
    setName('')
    load()
  }

  async function revoke(t: TokenRecord) {
    if (!window.confirm(`Revoke "${t.name}"? Anything using it stops working at once.`)) return
    const res = await fetch(`/api/access/tokens/${t.id}`, { method: 'DELETE' })
    if (!res.ok) return setError(await readError(res))
    load()
  }

  const live = (tokens ?? []).filter((t) => !t.revokedAt)

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-500">Your API tokens</h2>
        <p className="text-sm text-neutral-400 mt-1">
          A personal stand-in for a site&rsquo;s <code className="bg-white/10 px-1 rounded">HTML_STORIES_TOKEN</code>.
          It publishes HTML stories as you, with your role, on every site you have one: a publisher&rsquo;s token only
          touches their own stories, an editor&rsquo;s cannot create or publish. Use one per agent or machine, and
          revoke it here if it leaks.
        </p>
      </div>

      {fresh && (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/5 p-4 space-y-2">
          <p className="text-sm text-emerald-100">
            Copy <span className="font-medium">{fresh.name}</span> now. It is not shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 truncate bg-neutral-900 border border-white/10 rounded-lg px-3 py-2 text-xs text-neutral-200">
              {fresh.token}
            </code>
            <button
              type="button"
              className={BUTTON}
              onClick={async () => {
                await navigator.clipboard.writeText(fresh.token)
                setCopied(true)
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className={BUTTON} onClick={() => setFresh(null)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
          <pre className="text-xs bg-neutral-900 border border-white/10 rounded-lg p-3 overflow-x-auto text-neutral-400">{`curl -X POST "https://vizmaya.fyi/api/html-stories?slug=my-story" \\
  -H "Authorization: Bearer <token>" \\
  -H "Content-Type: text/html" --data-binary @story.html`}</pre>
          <p className="text-xs text-neutral-500">
            The Vismay MCP takes the same token: set it as <code className="bg-white/10 px-1 rounded">HTML_STORIES_TOKEN</code> in the local server&rsquo;s
            env, or send it as the bearer to the hosted one.
          </p>
        </div>
      )}

      <form onSubmit={create} className="flex flex-wrap items-center gap-2">
        <input
          className={`${INPUT} flex-1 min-w-48`}
          placeholder="What will use it? e.g. Claude Code on my laptop"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          disabled={disabled}
        />
        <button type="submit" className={BUTTON} disabled={busy || disabled || !name.trim()}>
          <Key size={14} />
          Create token
        </button>
      </form>
      {disabled && (
        <p className="text-xs text-neutral-500">Tokens act with your roles. Grant the first role below, then come back.</p>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {tokens && live.length === 0 && <p className="text-sm text-neutral-500">No tokens yet.</p>}
      {live.length > 0 && (
        <ul className="divide-y divide-white/5 rounded-lg border border-white/10">
          {live.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm truncate">{t.name}</div>
                <div className="text-xs text-neutral-500">
                  <code>{t.prefix}…</code> · created {when(t.createdAt)} · last used {when(t.lastUsedAt)}
                </div>
              </div>
              <button type="button" className={BUTTON} onClick={() => revoke(t)}>
                <Trash size={14} />
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function People({
  me,
  apps,
  appLabel,
}: {
  me: Me
  apps: Array<{ slug: string; name: string }>
  appLabel: (slug: string) => string
}) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const options = me.isSuperAdmin ? [{ slug: ALL_APPS, name: 'All apps' }, ...apps] : apps
  const [app, setApp] = useState(options[0]?.slug ?? '')
  const [role, setRole] = useState<AccessRole>('publisher')

  // Bumped to read the list again after a change.
  const [version, setVersion] = useState(0)
  const load = () => setVersion((v) => v + 1)

  useEffect(() => {
    let alive = true
    fetch('/api/access/members').then(async (res) => {
      if (!alive) return
      if (!res.ok) return setError(await readError(res))
      setMembers(((await res.json()) as { members: Member[] }).members)
    })
    return () => {
      alive = false
    }
  }, [version])

  async function grant(body: { email: string; app: string; role: AccessRole; password?: string }) {
    setBusy(true)
    setError(null)
    setNotice(null)
    const res = await fetch('/api/access/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    setBusy(false)
    if (!res.ok) {
      setError(await readError(res))
      return false
    }
    const out = (await res.json()) as { created: boolean; passwordSet: boolean }
    if (out.created) {
      setNotice(
        out.passwordSet
          ? `Created an account for ${body.email} with that password.`
          : `Created an account for ${body.email}. No password was set: they sign in with Google.`,
      )
    }
    // The first grant moves this session from the allowlist to roles.
    if (me.source === 'allowlist') window.location.reload()
    else load()
    return true
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (await grant({ email: email.trim(), app, role, ...(password ? { password } : {}) })) {
      setEmail('')
      setPassword('')
    }
  }

  async function remove(m: Member, appSlug: string) {
    const who = m.email ?? m.userId
    if (!window.confirm(`Remove ${who} from ${appLabel(appSlug)}?`)) return
    setError(null)
    const res = await fetch('/api/access/members', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: m.userId, app: appSlug }),
    })
    if (!res.ok) return setError(await readError(res))
    load()
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-500">People</h2>
        <p className="text-sm text-neutral-400 mt-1">
          {me.isSuperAdmin
            ? 'Everyone who can use admin, and their role in each app.'
            : 'The people with a role in the apps you administer.'}
        </p>
      </div>

      <form onSubmit={add} className="flex flex-wrap items-end gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
        <label className="flex flex-col gap-1 text-xs text-neutral-500 flex-1 min-w-52">
          Email
          <input
            className={INPUT}
            type="email"
            required
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          App
          <select className={INPUT} value={app} onChange={(e) => setApp(e.target.value)}>
            {options.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          Role
          <select className={INPUT} value={role} onChange={(e) => setRole(e.target.value as AccessRole)}>
            {ACCESS_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500 min-w-44">
          Password (new accounts, optional)
          <input
            className={INPUT}
            type="password"
            autoComplete="new-password"
            placeholder="Blank: Google sign-in"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" className={BUTTON} disabled={busy || !email.trim() || !app}>
          <UserPlus size={14} />
          Add
        </button>
      </form>
      <p className="text-xs text-neutral-500">
        Adding someone who already has a role in that app changes it. An email with no account gets one; the password
        only applies then.
      </p>
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {members && members.length === 0 && (
        <p className="text-sm text-neutral-500">Nobody has a role yet.</p>
      )}
      {members && members.length > 0 && (
        <ul className="divide-y divide-white/5 rounded-lg border border-white/10">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1 text-sm truncate">
                {m.email ?? <span className="text-neutral-500">{m.userId}</span>}
                {m.userId === me.id && <span className="ml-2 text-xs text-neutral-500">you</span>}
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {Object.entries(m.memberships)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([appSlug, r]) => (
                    <li
                      key={appSlug}
                      className={`inline-flex items-center gap-1 text-xs pl-2 pr-1 py-0.5 rounded-md border ${ROLE_TONE[r]}`}
                    >
                      {appLabel(appSlug)} ·
                      <select
                        className="bg-transparent focus:outline-none cursor-pointer"
                        value={r}
                        aria-label={`Role in ${appLabel(appSlug)}`}
                        disabled={busy || !m.email}
                        onChange={(e) => m.email && grant({ email: m.email, app: appSlug, role: e.target.value as AccessRole })}
                      >
                        {ACCESS_ROLES.map((opt) => (
                          <option key={opt} value={opt} className="bg-neutral-900 text-neutral-100">
                            {ROLE_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="p-0.5 rounded hover:bg-white/10"
                        aria-label={`Remove from ${appLabel(appSlug)}`}
                        onClick={() => remove(m, appSlug)}
                      >
                        <X size={12} />
                      </button>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {!members && !error && (
        <p className="text-sm text-neutral-500 inline-flex items-center gap-1.5">
          <Plus size={14} className="animate-pulse" /> Loading…
        </p>
      )}
    </section>
  )
}
