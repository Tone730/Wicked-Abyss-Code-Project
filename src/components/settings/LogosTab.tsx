import { LOGOS } from '../../logos'
import { useApp } from '../../store'

export function LogosTab() {
  const selected = useApp(state => state.settings?.logo ?? 1)
  const updateSettings = useApp(state => state.updateSettings)
  return (
    <section className="rounded-2xl border border-line bg-canvas p-5">
      <h3 className="mb-1 mt-0 text-sm font-semibold text-fg">Wicked AI logo selection</h3>
      <p className="mb-4 mt-0 text-xs leading-relaxed text-fg-3">Choose one of the four preserved logo styles. Your selection is saved with your app settings and used across supported app surfaces.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([1, 2, 3, 4] as const).map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => void updateSettings({ logo: id })}
            className={`flex min-h-[150px] flex-col items-center justify-center gap-3 rounded-xl border p-3 transition-colors ${selected === id ? 'border-accent bg-accent/10' : 'border-line bg-primary hover:border-accent/50'}`}
          >
            <img src={LOGOS[id].full} alt={`Wicked AI logo style ${id}`} className="max-h-20 w-full object-contain" draggable={false} />
            <span className="text-xs font-medium text-fg">{`Style ${id}`}</span>
            <span className="text-[10px] text-fg-3">{selected === id ? 'Selected' : 'Select logo'}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
