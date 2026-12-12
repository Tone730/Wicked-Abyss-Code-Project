import { useState } from 'react'
import { STUDIOS, STUDIO_STATUS_LABEL } from '../studios/catalog'

const LESSON = [
  {
    title: 'Unexpected persistence',
    evidence: 'A fictional program creates a startup entry even though the user never enabled “launch at sign-in.”',
    choices: ['Normal application update', 'Potential persistence behavior', 'Evidence of a network outage'],
    answer: 1,
    hint: 'Persistence allows software to run again after a restart.',
    explanation: 'An unexpected startup entry is a persistence clue. In a real investigation, record the entry name, path, timestamp, and signature before drawing conclusions. One clue alone does not prove malware.',
  },
  {
    title: 'Unusual outbound connection',
    evidence: 'A fictional note-taking app contacts an unfamiliar domain every 30 seconds while idle.',
    choices: ['Worth checking against expected app behavior', 'Proof that files were stolen', 'Definitely harmless because it is periodic'],
    answer: 0,
    hint: 'Look for context and compare the destination with the app’s documented services.',
    explanation: 'Repeated outbound traffic from an idle app deserves investigation, but it is not proof of exfiltration. Preserve the timestamp, destination, process, and packet metadata; then compare with a known-good baseline.',
  },
  {
    title: 'Suspicious file metadata',
    evidence: 'A document viewer launches a script interpreter with an encoded command immediately after opening an unexpected attachment.',
    choices: ['Routine document rendering', 'A behavior chain requiring escalation', 'A confirmed infection without further review'],
    answer: 1,
    hint: 'Consider the parent process, child process, command line, and user action together.',
    explanation: 'An unexpected document spawning a script interpreter with an encoded command is a strong suspicious behavior chain. Isolate the sample in a lab and collect process and file metadata. Do not execute it to “see what happens.”',
  },
]

function TrainingLesson({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [score, setScore] = useState(0)
  const [answers, setAnswers] = useState<boolean[]>([])
  const question = LESSON[step] ?? LESSON[0]
  const complete = step === LESSON.length
  const correct = submitted && selected === question?.answer

  const reset = () => {
    setStep(0)
    setSelected(null)
    setSubmitted(false)
    setHintShown(false)
    setScore(0)
    setAnswers([])
  }

  const submit = () => {
    if (selected === null || submitted) return
    const isCorrect = selected === question.answer
    setAnswers(current => [...current, isCorrect])
    if (isCorrect) setScore(current => current + 1)
    setSubmitted(true)
  }

  const next = () => {
    setStep(current => current + 1)
    setSelected(null)
    setSubmitted(false)
    setHintShown(false)
  }

  return (
    <section className="mx-auto w-full max-w-[720px]">
      <button type="button" onClick={onBack} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to studios</button>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI Training Center</p>
          <h3 className="mb-0 mt-1 text-lg font-semibold text-fg">Malware Analysis: Spot the Clue</h3>
          <p className="mb-0 mt-1 text-xs text-fg-3">A fictional, offline case study. No files are opened or executed.</p>
        </div>
        <div className="rounded-xl border border-line bg-primary px-3 py-2 text-right">
          <p className="m-0 text-[10px] text-fg-3">Score</p>
          <p className="m-0 text-lg font-semibold tabular-nums text-fg">{score}/{LESSON.length}</p>
        </div>
      </div>

      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-hover">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(step / LESSON.length) * 100}%` }} />
      </div>

      {complete ? (
        <div className="rounded-2xl border border-line bg-primary p-6">
          <p className="m-0 text-[10px] font-semibold uppercase tracking-widest text-accent-light">Case complete</p>
          <h4 className="mb-2 mt-2 text-xl font-semibold text-fg">You scored {score} out of {LESSON.length}</h4>
          <p className="text-sm text-fg-2">{score === LESSON.length ? 'Excellent analysis. You recognized all three suspicious behavior patterns.' : 'Good practice. Review the explanations and try again to strengthen your analysis.'}</p>
          <div className="my-5 grid gap-2">
            {LESSON.map((item, index) => (
              <div key={item.title} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
                <span className="text-fg-2">{index + 1}. {item.title}</span>
                <span className={answers[index] ? 'text-emerald-400' : 'text-amber-300'}>{answers[index] ? 'Correct' : 'Review'}</span>
              </div>
            ))}
          </div>
          <button type="button" onClick={reset} className="rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110">Play again</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-primary p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-fg-3">Clue {step + 1} of {LESSON.length}</span>
            <span className="text-[10px] text-fg-3">Choose the best interpretation</span>
          </div>
          <h4 className="mb-3 mt-0 text-base font-semibold text-fg">{question.title}</h4>
          <blockquote className="m-0 rounded-xl border-l-2 border-accent bg-hover/60 p-4 text-sm leading-relaxed text-fg-2">{question.evidence}</blockquote>
          <div className="mt-4 grid gap-2">
            {question.choices.map((choice, index) => (
              <button
                key={choice}
                type="button"
                disabled={submitted}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
                className={`rounded-xl border px-4 py-3 text-left text-xs transition-colors ${selected === index ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-panel text-fg-2 hover:border-line-strong'} ${submitted && index === question.answer ? 'border-emerald-500 bg-emerald-500/10' : ''} ${submitted && selected === index && !correct ? 'border-amber-500 bg-amber-500/10' : ''}`}
              >
                <span className="mr-2 text-fg-3">{String.fromCharCode(65 + index)}.</span>{choice}
              </button>
            ))}
          </div>
          {hintShown && <p className="mt-4 rounded-lg border border-line bg-hover/60 p-3 text-xs text-fg-2"><strong>Hint:</strong> {question.hint}</p>}
          {submitted && (
            <div className="mt-4 rounded-xl border border-line bg-panel p-4" role="status">
              <p className={`m-0 text-xs font-semibold ${correct ? 'text-emerald-400' : 'text-amber-300'}`}>{correct ? 'Correct — good catch.' : 'Not quite. Here is why.'}</p>
              <p className="mb-0 mt-2 text-xs leading-relaxed text-fg-2">{question.explanation}</p>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setHintShown(true)} disabled={hintShown || submitted} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover disabled:opacity-40">Show hint</button>
            {!submitted
              ? <button type="button" onClick={submit} disabled={selected === null} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Check answer</button>
              : <button type="button" onClick={next} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white">{step === LESSON.length - 1 ? 'See results' : 'Next clue →'}</button>}
          </div>
        </div>
      )}
      <p className="mb-0 mt-4 text-[10px] leading-relaxed text-fg-3">Training simulation only. Real incident response requires corroborating evidence, documented handling, and an isolated analysis environment.</p>
    </section>
  )
}

export function StudioHub({ onClose, onLaunch }: { onClose: () => void; onLaunch: (prompt: string) => void }) {
  const [trainingOpen, setTrainingOpen] = useState(false)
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
        {trainingOpen ? (
          <TrainingLesson onBack={() => setTrainingOpen(false)} />
        ) : (
          <>
            <header className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI</p>
                <h2 id="studio-hub-title" className="m-0 text-xl font-semibold text-fg">Studio Hub</h2>
                <p className="mt-2 max-w-[620px] text-sm text-fg-3">
                  Choose a workspace. Available foundations open with a task prompt; planned studios start with a scoped implementation session.
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close Studio Hub" className="rounded-lg border border-line px-3 py-2 text-sm text-fg-2 hover:bg-hover">Close</button>
            </header>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {STUDIOS.map(studio => (
                <article key={studio.id} className="flex flex-col rounded-xl border border-line bg-primary/70 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-sm font-semibold text-fg">{studio.name}</h3>
                    <span className={studio.status === 'foundation'
                      ? 'rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300'
                      : 'rounded-full border border-line-strong bg-hover px-2 py-1 text-[10px] text-fg-3'}>
                      {STUDIO_STATUS_LABEL[studio.status]}
                    </span>
                  </div>
                  <p className="mb-3 mt-0 text-xs leading-relaxed text-fg-3">{studio.description}</p>
                  <ul className="mb-4 mt-0 grid list-disc gap-1 pl-4 text-xs text-fg-2">
                    {studio.capabilities.map(capability => <li key={capability}>{capability}</li>)}
                  </ul>
                  <button
                    type="button"
                    onClick={() => studio.id === 'training' ? setTrainingOpen(true) : onLaunch(studio.launchPrompt)}
                    className="mt-auto self-start rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-light transition-colors hover:bg-accent hover:text-white"
                  >
                    {studio.id === 'training' ? 'Play first lesson' : studio.status === 'foundation' ? 'Open workspace' : 'Start implementation plan'}
                  </button>
                </article>
              ))}
            </div>
            <p className="mb-0 mt-5 border-t border-line pt-4 text-[11px] text-fg-3">
              Planned studios start a design and implementation task; they do not imply integrations or tools are already installed.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
