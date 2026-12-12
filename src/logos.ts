import type { LogoId } from '@shared/types'
import full from './assets/logos/wicked-ai.svg'
import mark from './assets/logos/wicked-ai-mark.svg'
import { useApp } from './store'

/** One unified Wicked AI identity across the app and all window surfaces. */
export const LOGOS: Record<LogoId, { full: string; mark: string }> = {
  1: { full, mark },
  2: { full, mark },
  3: { full, mark },
  4: { full, mark },
}

export function useLogo(): { full: string; mark: string } {
  const id = useApp(state => state.settings?.logo ?? 1)
  return LOGOS[id]
}
