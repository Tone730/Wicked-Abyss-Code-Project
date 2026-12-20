import { useEffect, useState } from 'react'
import type { UsageData } from '@shared/types'
import { useT } from '../../i18n'
import { ConfirmButton, Spinner } from '../ui'

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function formatCost(usd: number): string {
  if (usd === 0) return '$0'
  if (usd < 0.01) return `$${usd.toFixed(4)}`
  return `$${usd.toFixed(2)}`
}

/** Tokens, estimated cost and per-model breakdown (stats.json in user data). */
export function UsageTab() {
  const t = useT()
  const [usage, setUsage] = useState<UsageData | null>(null)

  useEffect(() => {
    void window.abyss.usage.get().then(setUsage)
  }, [])

  if (!usage) {
    return (
      <div className="flex items-center gap-2 py-8 text-[13px] text-fg-3">
        <Spinner size={15} /> {t('usage.loading')}
      </div>
    )
  }

  const cards: { label: string; value: string }[] = [
    { label: t('usage.messages'), value: String(usage.totalMessages) },
    { label: t('usage.tokens_in'), value: formatTokens(usage.totalTokensIn) },
    { label: t('usage.tokens_out'), value: formatTokens(usage.totalTokensOut) },
    { label: t('usage.est_cost'), value: formatCost(usage.estCostUsd) },
    { label: t('usage.tool_calls'), value: String(usage.toolCalls) },
    { label: t('usage.avg_latency'), value: `${(Math.round(usage.avgResponseMs / 100) / 10).toFixed(1)} s` },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        {cards.map(card => (
          <div key={card.label} className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-4">
            <p className="m-0 text-[12px] font-medium uppercase tracking-[0.05em] text-fg-4">{card.label}</p>
            <p className="m-0 mt-1 text-[20px] font-semibold tracking-[-0.01em] text-fg">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <p className="m-0 text-[13.5px] font-medium text-fg">{t('usage.by_model')}</p>
        <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('usage.by_model_desc')}</p>
        {usage.byModel.length === 0 ? (
          <p className="m-0 mt-4 text-[13px] text-fg-3">{t('usage.empty')}</p>
        ) : (
          <table className="mt-4 w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line-2 text-left text-[11.5px] uppercase tracking-[0.05em] text-fg-4">
                <th className="py-2 pr-3 font-medium">{t('model.title')}</th>
                <th className="py-2 pr-3 text-right font-medium">{t('usage.messages')}</th>
                <th className="py-2 pr-3 text-right font-medium">{t('usage.tokens_in')}</th>
                <th className="py-2 pr-3 text-right font-medium">{t('usage.tokens_out')}</th>
                <th className="py-2 text-right font-medium">{t('usage.est_cost')}</th>
              </tr>
            </thead>
            <tbody>
              {usage.byModel.map(entry => (
                <tr key={entry.model} className="border-b border-line last:border-0">
                  <td className="max-w-[260px] truncate py-2 pr-3 font-mono text-[12px] text-fg-2">{entry.model}</td>
                  <td className="py-2 pr-3 text-right text-fg-2">{entry.messages}</td>
                  <td className="py-2 pr-3 text-right text-fg-2">{formatTokens(entry.tokensIn)}</td>
                  <td className="py-2 pr-3 text-right text-fg-2">{formatTokens(entry.tokensOut)}</td>
                  <td className="py-2 text-right text-fg">{formatCost(entry.estCostUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between gap-4">
        <p className="m-0 text-[12px] text-fg-4">
          {t('usage.since', { date: usage.created.slice(0, 10) })}
          {usage.lastUsed ? ` · ${t('usage.last_used', { date: usage.lastUsed.slice(0, 10) })}` : ''}
        </p>
        <ConfirmButton
          label={t('usage.reset')}
          confirmLabel={t('common.sure')}
          className="h-9 border border-line-2 px-3 text-[13px]"
          onConfirm={() => void window.abyss.usage.reset().then(setUsage)}
        >
          {t('usage.reset')}
        </ConfirmButton>
      </div>
    </div>
  )
}
