import type { LogoId } from '@shared/types'
import full1 from './assets/logos/logo1.png'
import full2 from './assets/logos/logo2.png'
import full3 from './assets/logos/logo3.png'
import full4 from './assets/logos/logo4.png'
import mark1 from './assets/logos/mark1.png'
import mark2 from './assets/logos/mark2.png'
import mark3 from './assets/logos/mark3.png'
import mark4 from './assets/logos/mark4.png'
import { useApp } from './store'

/** Preserve the four selectable identity variants while keeping the Wicked AI brand assets. */
export const LOGOS: Record<LogoId, { full: string; mark: string }> = {
  1: { full: full1, mark: mark1 },
  2: { full: full2, mark: mark2 },
  3: { full: full3, mark: mark3 },
  4: { full: full4, mark: mark4 },
}

export function useLogo(): { full: string; mark: string } {
  const id = useApp(state => state.settings?.logo ?? 1)
  return LOGOS[id]
}
