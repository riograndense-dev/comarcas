import { useMemo, useState } from 'react'
import { fmtBRL, fmtPct, pctOf } from '../utils/format'
import ChartCanvas from './ChartCanvas'
import { Card, PALETTE, Segmented } from './ui'

/**
 * Participacao percentual de cada item no total.
 * items: [{ id, label, value }] (ja ordenado). Alterna Barras <-> Pizza.
 */
export default function ShareChartCard({ title, subtitle, items, total, top = 10, height = 320, onSelect, selectedId, actions }) {
  const [mode, setMode] = useState('bars')
  const grand = total ?? items.reduce((s, i) => s + i.value, 0)

  const shown = useMemo(() => {
    const head = items.slice(0, top)
    const rest = items.slice(top).reduce((s, i) => s + i.value, 0)
    return rest > 0 ? [...head, { id: 'outros', label: 'Outras', value: rest }] : head
  }, [items, top])

  const config = useMemo(() => {
    const pct = shown.map((i) => pctOf(i.value, grand))
    const colors = shown.map((s, i) => (selectedId && s.id === selectedId ? '#d9ca29' : s.id === 'outros' ? '#98bd8a' : PALETTE[i % PALETTE.length]))
    const tip = {
      callbacks: {
        label: (c) => {
          const it = shown[c.dataIndex]
          return `${fmtPct(pct[c.dataIndex])} · ${fmtBRL(it.value)}`
        },
      },
    }
    if (mode === 'pie') {
      return {
        type: 'doughnut',
        data: { labels: shown.map((s) => s.label), datasets: [{ data: pct, backgroundColor: colors, borderColor: '#fdfae7', borderWidth: 2 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '55%', plugins: { legend: { position: 'right', labels: { boxWidth: 12 } }, tooltip: tip } },
      }
    }
    return {
      type: 'bar',
      data: { labels: shown.map((s) => s.label), datasets: [{ data: pct, backgroundColor: colors, borderRadius: 4 }] },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        onClick: (_, els) => els[0] && onSelect?.(shown[els[0].index].id),
        plugins: { legend: { display: false }, tooltip: tip },
        scales: {
          x: { ticks: { callback: (v) => `${v}%` }, grid: { color: 'rgba(37,40,35,.07)' } },
          y: { grid: { display: false } },
        },
      },
    }
  }, [shown, grand, mode, selectedId, onSelect])

  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={
        <div className="flex gap-2">
          {actions}
          <Segmented
            label="Tipo de gráfico"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'bars', label: 'Barras' },
              { value: 'pie', label: 'Pizza' },
            ]}
          />
        </div>
      }
    >
      <ChartCanvas config={config} height={height} label={title} />
    </Card>
  )
}
