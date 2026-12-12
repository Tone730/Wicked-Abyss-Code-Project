import { STUDIOS, STUDIO_STATUS_LABEL } from '../studios/catalog'

export function StudioHub({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm"
      role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-hub-title"
        className="max-h-[min(760px,90vh)] w-full max-w-[960px] overflow-y-auto rounded-2xl border border-line bg-panel p-6 shadow-2xl"
      >
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI</p>
            <h2 id="studio-hub-title" className="m-0 text-xl font-semibold text-fg">Studio Hub</h2>
            <p className="mt-2 max-w-[620px] text-sm text-fg-3">
              A unified workspace for development, reverse engineering, defensive security, research, and training.
              Status labels distinguish existing foundations from planned work.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Studio Hub" className="rounded-lg border border-line px-3 py-2 text-sm text-fg-2 hover:bg-hover">
            Close
          </button>
        </header>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {STUDIOS.map(studio => (
            <article key={studio.id} className="rounded-xl border border-line bg-primary/70 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-semibold text-fg">{studio.name}</h3>
                <span className={studio.status === 'foundation'
                  ? 'rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300'
                  : 'rounded-full border border-line-strong bg-hover px-2 py-1 text-[10px] text-fg-3'}>
                  {STUDIO_STATUS_LABEL[studio.status]}
                </span>
              </div>
              <p className="mb-3 mt-0 text-xs leading-relaxed text-fg-3">{studio.description}</p>
              <ul className="m-0 grid list-disc gap-1 pl-4 text-xs text-fg-2">
                {studio.capabilities.map(capability => <li key={capability}>{capability}</li>)}
              </ul>
            </article>
          ))}
        </div>
        <p className="mb-0 mt-5 border-t border-line pt-4 text-[11px] text-fg-3">
          Planned integrations are not presented as working features until their implementation and tests are complete.
        </p>
      </section>
    </div>
  )
}
