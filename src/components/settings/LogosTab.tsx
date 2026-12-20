import type { LogoId } from '@shared/types'
import { useT } from '../../i18n'
import { LOGOS } from '../../logos'
import { useApp } from '../../store'
import { THEMES } from '../CommandPalette'
import { CheckCircle } from '../icons'
import { Badge, cx } from '../ui'

export function LogosTab() {
  const t = useT()
  const current = useApp(s => s.settings?.logo ?? 1)
  const theme = useApp(s => s.settings?.theme ?? 'abyss')
  const update = useApp(s => s.updateSettings)
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="m-0 text-[13.5px] font-medium text-fg">{t('logos.theme')}</p>
        <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('logos.theme_desc')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {THEMES.map(entry => (
            <button
              key={entry.id}
              type="button"
              onClick={() => void update({ theme: entry.id })}
              className={cx(
                'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px] transition-colors',
                theme === entry.id ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-canvas text-fg-2 hover:border-line-strong',
              )}
            >
              <span className="h-3.5 w-3.5 rounded-full" style={{ background: entry.swatch }} />
              {entry.label}
              {theme === entry.id && <CheckCircle size={15} className="text-accent-light" />}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
      {([1, 2, 3, 4] as LogoId[]).map(id => {
        const selected = id === current
        return (
          <button
            key={id}
            type="button"
            onClick={() => void update({ logo: id })}
            className={cx(
              'group relative flex h-[200px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border p-6 transition-all',
              selected ? 'border-[rgba(123,63,242,0.7)] bg-[radial-gradient(80%_70%_at_50%_30%,rgba(123,63,242,0.22),transparent_75%)]' : 'border-line bg-canvas hover:border-line-strong',
            )}
          >
            <img src={LOGOS[id].full} alt={`Logo ${id}`} className="max-h-[140px] max-w-[85%] object-contain transition-transform duration-300 group-hover:scale-[1.03]" draggable={false} />
            <span className="absolute left-3 top-3 font-mono text-[11px] text-fg-4">0{id}</span>
            {selected && (
              <span className="absolute right-3 top-3 flex items-center gap-1.5">
                <Badge tone="accent">{t('logos.current')}</Badge>
                <CheckCircle size={18} className="text-accent-light" />
              </span>
            )}
          </button>
        )
      })}
      </div>
    </div>
  )
}
