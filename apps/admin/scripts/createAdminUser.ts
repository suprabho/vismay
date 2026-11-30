/**
 * Provision an admin user in Supabase Auth.
 *
 * Admin signup is closed (no public sign-up page) — users are created here with
 * the service-role key (or from the Access page, which also gives them a
 * role). The `054_admin_profiles` trigger auto-creates the matching
 * `public.profiles` row.
 *
 * Run:
 *   pnpm --filter admin run create-admin-user <email> <password>
 *
 * An account is not access: this project's auth is shared with the consumer
 * apps. Give the new account a role next (admin_memberships, migration 109):
 *   pnpm --filter admin run grant-access <email> <app|*> <admin|publisher|editor>
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (already in .env;
 * loaded via the script's `tsx --env-file=.env`).
 */
import { createClient } from '@supabase/supabase-js'

async function main() {
  const [email, password] = process.argv.slice(2)
  if (!email || !password) {
    console.error('usage: pnpm --filter admin run create-admin-user <email> <password>')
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

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // internal tool — skip the confirmation email
  })
  if (error) {
    console.error('failed to create user:', error.message)
    process.exit(1)
  }
  console.log('created user:', data.user?.email, '·', data.user?.id)

  // This Supabase project is shared with footshorts, so an account alone gets
  // nobody into admin: access is a role in admin_memberships.
  console.log(
    `\nNext, give the account a role (or add it on the Access page):\n` +
      `   pnpm --filter admin run grant-access ${email} <app|*> <admin|publisher|editor>`,
  )
}

main()
