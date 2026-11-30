import { notFound, redirect } from 'next/navigation'
import { isAuthed } from '@/lib/adminAuth'
import { htmlStoriesBasePath, htmlStoryAppForSection, htmlStorySiteUrl } from '@/lib/htmlStoryApps'
import HtmlStoryEditorClient from '@/components/html-stories/HtmlStoryEditorClient'
import { StoryControlsProvider } from '@/components/access/StoryControls'
import { htmlStoryControls } from '@/lib/access/storyAccess'

export const dynamic = 'force-dynamic'

export default async function AppHtmlStoryPage({ params }: { params: Promise<{ appSlug: string; slug: string }> }) {
  const { appSlug, slug } = await params
  const app = htmlStoryAppForSection(appSlug)
  if (!app || app === 'vizmaya-fyi') notFound()
  if (!(await isAuthed())) redirect(`/login?next=/${appSlug}/html-stories/${slug}`)
  return (
    <StoryControlsProvider value={await htmlStoryControls(app, slug)}>
      <HtmlStoryEditorClient
        slug={slug}
        create={false}
        siteUrl={htmlStorySiteUrl(app)}
        app={app}
        basePath={htmlStoriesBasePath(app)}
      />
    </StoryControlsProvider>
  )
}
