import StoriesManager from '@/components/section/StoriesManager'
import { StoryControlsProvider } from '@/components/access/StoryControls'
import { storyListControls } from '@/lib/access/storyAccess'

export const dynamic = 'force-dynamic'

// Vizmaya's Stories tab is scoped to the vizmaya-fyi app. The manager splits it
// into Home (a drag-orderable replica of the live bento grid), Drafts, and
// Archive. Uploads are tagged to vizmaya-fyi and moving a story to another app
// drops it from this list.
export default async function AdminHome() {
  return (
    <StoryControlsProvider value={await storyListControls('vizmaya-fyi')}>
      <StoriesManager appSlug="vizmaya-fyi" basePath="/vizmaya" />
    </StoryControlsProvider>
  )
}
