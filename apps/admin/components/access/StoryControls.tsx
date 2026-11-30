'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { ALL_STORY_CONTROLS, type StoryControls } from '@vismay/content-source/accessRoles'

/**
 * Which story controls the signed-in person's role allows on this page: the
 * page (a server component) works it out with lib/access/storyAccess.ts and
 * wraps its client tree in the provider; the list and editor components read
 * it and leave out what would be refused. The routes enforce the same rules
 * whatever is shown.
 *
 * Without a provider everything is offered, which is right for the screens
 * only admins reach.
 */
const StoryControlsContext = createContext<StoryControls>(ALL_STORY_CONTROLS)

export function StoryControlsProvider({ value, children }: { value: StoryControls; children: ReactNode }) {
  return <StoryControlsContext.Provider value={value}>{children}</StoryControlsContext.Provider>
}

export function useStoryControls(): StoryControls {
  return useContext(StoryControlsContext)
}
