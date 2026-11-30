import { notFound, redirect } from 'next/navigation'
import { isAuthed } from '@/lib/adminAuth'
import { htmlStoriesBasePath, htmlStoryAppForSection, htmlStorySiteUrl } from '@/lib/htmlStoryApps'
import HtmlStoryEditorClient from '@/components/html-stories/HtmlStoryEditorClient'
import { StoryControlsProvider } from '@/components/access/StoryControls'
import { htmlStoryControls } from '@/lib/access/storyAccess'

export const dynamic = 'force-dynamic'

export default async function AppNewHtmlStoryPage({ params }: { params: Promise<{ appSlug: string }> }) {
  const { appSlug } = await params
  const app = htmlStoryAppForSection(appSlug)
  if (!app || app === 'vizmaya-fyi') notFound()
  if (!(await isAuthed())) redirect(`/login?next=/${appSlug}/html-stories/new`)
  const controls = await htmlStoryControls(app)
  // A role that cannot create stories has nothing to do here.
  if (!controls.create) redirect(htmlStoriesBasePath(app))
  return (
    <StoryControlsProvider value={controls}>
      <HtmlStoryEditorClient slug="" create siteUrl={htmlStorySiteUrl(app)} app={app} basePath={htmlStoriesBasePath(app)} />
    </StoryControlsProvider>
  )
}
