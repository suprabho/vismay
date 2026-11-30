import { redirect } from 'next/navigation'
import { isAuthed } from '@/lib/adminAuth'
import { vizmayaPublicUrl } from '@/lib/publicSite'
import HtmlStoryEditorClient from '@/components/html-stories/HtmlStoryEditorClient'
import { StoryControlsProvider } from '@/components/access/StoryControls'
import { htmlStoryControls } from '@/lib/access/storyAccess'

export const dynamic = 'force-dynamic'

export default async function HtmlStoryAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!(await isAuthed())) redirect(`/login?next=/vizmaya/html-stories/${slug}`)
  return (
    <StoryControlsProvider value={await htmlStoryControls('vizmaya-fyi', slug)}>
      <HtmlStoryEditorClient slug={slug} create={false} siteUrl={vizmayaPublicUrl} app="vizmaya-fyi" basePath="/vizmaya/html-stories" />
    </StoryControlsProvider>
  )
}
