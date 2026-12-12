import { useLogo } from '../../logos'

export function LogosTab() {
  const { full } = useLogo()
  return (
    <section className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-line bg-canvas p-8 text-center">
      <img src={full} alt="Wicked AI" className="w-full max-w-[360px]" draggable={false} />
      <h3 className="mb-1 mt-8 text-base font-semibold text-fg">Wicked AI identity</h3>
      <p className="m-0 max-w-[420px] text-sm leading-relaxed text-fg-3">
        The Wicked AI brand is unified across the desktop app, welcome screen, window icon, and installer.
      </p>
    </section>
  )
}
