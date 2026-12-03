/**
 * Grant, change, remove or list admin access from the command line
 * (admin_memberships, migration 109). The Access page (/access) does the same
 * in the browser; this is for the first super admin and for scripted setups.
 *
 * Run:
 *   pnpm --filter admin run grant-access <email> <app|*> <admin|publisher|editor>
 *   pnpm --filter admin run grant-access <email> <app|*> --remove
 *   pnpm --filter admin run grant-access --list
 *   pnpm --filter admin run grant-access --from-allowlist
 *
 * `app` is an app slug (vizmaya-fyi, footshorts, vizf1, …) or `*` for every
 * app; a `*` admin is a super admin. Quote the star in a shell: '*'.
 *
 * `--from-allowlist` is the one-step switch from the old email allowlist:
 * every existing account that ADMIN_ALLOWED_EMAILS admits becomes a super
 * admin, which is the access it has today. Narrow people down afterwards on
 * the Access page, then drop ADMIN_ALLOWED_EMAILS from the environment.
 *
 * The account must already exist (create-admin-user makes one). Uses
 * NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.
 */
import { createClient } from '@supabase/supabase-js'
import {
  countSuperAdmins,
  findUserIdByEmail,
  listMembers,
  loadMemberships,
  removeMembership,
  revokeAllApiTokens,
  setMembership,
} from '@vismay/content-source/access'
import { ALL_APPS, isAccessRole, isMembershipApp } from '@vismay/content-source/accessRoles'
import { isAllowedEmail } from '../lib/access/user'

const USAGE = `usage:
  grant-access <email> <app|*> <admin|publisher|editor>
  grant-access <email> <app|*> --remove
  grant-access --list
  grant-access --from-allowlist`

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function list() {
  const members = await listMembers()
  if (!members.length) return console.log('nobody has a role yet (admin is still on ADMIN_ALLOWED_EMAILS)')
  for (const m of members) {
    const roles = Object.entries(m.memberships)
      .map(([app, role]) => `${app === ALL_APPS ? 'all apps' : app}: ${role}`)
      .join(', ')
    console.log(`${m.email ?? m.userId}  ·  ${roles}`)
  }
}

async function fromAllowlist() {
  if (!process.env.ADMIN_ALLOWED_EMAILS) fail('ADMIN_ALLOWED_EMAILS is not set: nothing to convert')
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const PER_PAGE = 1000
  let granted = 0
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE })
    if (error) fail(`failed to list users: ${error.message}`)
    for (const u of data.users) {
      if (!isAllowedEmail(u.email)) continue
      const current = await loadMemberships(u.id)
      if (current && Object.keys(current).length) {
        console.log(`kept     ${u.email} (already has roles)`)
        continue
      }
      await setMembership({ userId: u.id, app: ALL_APPS, role: 'admin' })
      console.log(`granted  ${u.email}: super admin`)
      granted++
    }
    if (data.users.length < PER_PAGE) break
  }
  console.log(`\n${granted} account(s) made super admin. Admin now runs on roles: ADMIN_ALLOWED_EMAILS is no longer read.`)
}

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    fail('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env')
  }
  const args = process.argv.slice(2)
  if (args[0] === '--list') return list()
  if (args[0] === '--from-allowlist') return fromAllowlist()

  const [email, app, action] = args
  if (!email || !app || !action) fail(USAGE)
  if (!isMembershipApp(app)) fail(`app must be an app slug or '*', got "${app}"`)
  const userId = await findUserIdByEmail(email)
  if (!userId) fail(`no account with email ${email}\n   create one: pnpm --filter admin run create-admin-user <email> <password>`)

  const label = app === ALL_APPS ? 'all apps' : app
  if (action === '--remove') {
    const current = (await loadMemberships(userId)) ?? {}
    if (!current[app]) fail(`${email} has no role in ${label}`)
    if (app === ALL_APPS && current[app] === 'admin' && (await countSuperAdmins()) <= 1) {
      fail('that is the last super admin: make someone else one first')
    }
    await removeMembership(userId, app)
    if (Object.keys(current).length === 1) await revokeAllApiTokens(userId)
    return console.log(`removed ${email} from ${label}`)
  }
  if (!isAccessRole(action)) fail(`role must be admin, publisher or editor, got "${action}"\n\n${USAGE}`)
  await setMembership({ userId, app, role: action })
  console.log(`${email} is now ${action} of ${label}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
