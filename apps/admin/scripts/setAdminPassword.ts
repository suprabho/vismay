/**
 * Set a new password for an existing admin user in Supabase Auth.
 *
 * Admin has no forgot-password flow, and the dashboard's "Send password
 * recovery" email lands on the project's Site URL with no page to choose a new
 * password (and is subject to the shared project's email rate limit). This sets
 * the password directly with the service-role key: no email is sent, and it
 * takes effect immediately. Existing sessions stay signed in.
 *
 * Run:
 *   pnpm --filter admin run set-admin-password <email> <new-password>
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (already in .env;
 * loaded via the script's `tsx --env-file=.env`). See createAdminUser.ts to
 * provision a new admin instead.
 */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

const PER_PAGE = 1000

/** Supabase has no lookup-by-email in the admin API, so page through users. */
async function findUserByEmail(supabase: SupabaseClient, email: string): Promise<User | null> {
  const target = email.trim().toLowerCase()
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE })
    if (error) throw new Error(`failed to list users: ${error.message}`)
    const match = data.users.find((u) => u.email?.toLowerCase() === target)
    if (match) return match
    if (data.users.length < PER_PAGE) return null
  }
}

function isAllowlisted(email: string): boolean {
  const allow = (process.env.ADMIN_ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const target = email.trim().toLowerCase()
  const domain = target.slice(target.indexOf('@'))
  return allow.some((e) => (e.startsWith('@') ? e === domain : e === target))
}

async function main() {
  const [email, password] = process.argv.slice(2)
  if (!email || !password) {
    console.error('usage: pnpm --filter admin run set-admin-password <email> <new-password>')
    process.exit(1)
  }
  if (password.length < 8) {
    console.error('password must be at least 8 characters')
    process.exit(1)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env')
    process.exit(1)
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const user = await findUserByEmail(supabase, email)
  if (!user) {
    console.error(`no Supabase user with email ${email}`)
    console.error('   To provision one: pnpm --filter admin run create-admin-user <email> <password>')
    process.exit(1)
  }

  const { error } = await supabase.auth.admin.updateUserById(user.id, { password })
  if (error) {
    console.error('failed to set password:', error.message)
    process.exit(1)
  }
  console.log('password updated:', user.email, '·', user.id)

  // The project is shared with footshorts; a valid password alone doesn't grant
  // admin. Warn if this account will still be turned away at /login.
  if (!isAllowlisted(email)) {
    console.warn(
      `\n⚠️  ${email} is NOT in ADMIN_ALLOWED_EMAILS — it can sign in to Supabase but will be denied admin.\n` +
        `   Add it to ADMIN_ALLOWED_EMAILS in apps/admin/.env (comma-separated; '@domain' allowed).`,
    )
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
