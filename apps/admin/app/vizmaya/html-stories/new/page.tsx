import { redirect } from 'next/navigation'
import { isAuthed } from '@/lib/adminAuth'
import { vizmayaPublicUrl } from '@/lib/publicSite'
import HtmlStoryEditorClient from '@/components/html-stories/HtmlStoryEditorClient'
import { StoryControlsProvider } from '@/components/access/StoryControls'
import { htmlStoryControls } from '@/lib/access/storyAccess'

export const dynamic = 'force-dynamic'

export default async function NewHtmlStoryPage() {
  if (!(await isAuthed())) redirect('/login?next=/vizmaya/html-stories/new')
  const controls = await htmlStoryControls('vizmaya-fyi')
  // A role that cannot create stories has nothing to do here.
  if (!controls.create) redirect('/vizmaya/html-stories')
  return (
    <StoryControlsProvider value={controls}>
      <HtmlStoryEditorClient slug="" create siteUrl={vizmayaPublicUrl} app="vizmaya-fyi" basePath="/vizmaya/html-stories" />
    </StoryControlsProvider>
  )
}
