import { DateTime } from 'luxon'
import { useMemo, useState } from 'react'
import { toOHLC } from '../utils/ohlc'
import { fmtBRL, fmtBRL0, fmtCompact, fmtInt } from '../utils/format'
import ChartCanvas from './ChartCanvas'
import { Card, GREEN, Loading, RED, Segmented } from './ui'

const UNIT = { day: 'day', week: 'week', month: 'month' }
const fmtAxis = (v) => fmtCompact(v)

function sumBucket(serie, bucket, field) {
  if (bucket === 'day') return serie.map((p) => ({ x: DateTime.fromISO(p.DATA).toMillis(), y: Number(p[field]) || 0 }))
  const m = new Map()
  for (const p of serie) {
    const k = DateTime.fromISO(p.DATA).startOf(bucket).toMillis()
    m.set(k, (m.get(k) || 0) + (Number(p[field]) || 0))
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([x, y]) => ({ x, y }))
}

/**
 * Evolucao no tempo com alternancia Linha <-> Velas (OHLC).
 * Vela (semana/mes): abre = 1o dia, fecha = ultimo dia, max/min = maior/menor venda diaria.
 */
export default function TimeSeriesCard({ title, subtitle, serie, extended, minCandles, field = 'VLVENDA', money = true, height = 300, filters, loading }) {
  const [mode, setMode] = useState('line')
  const [bucket, setBucket] = useState('day')
  // com minCandles, as velas sempre sao diarias e usam a serie ampliada (>= minCandles velas)
  const fixedDaily = mode === 'candle' && !!minCandles
  const effBucket = fixedDaily ? 'day' : bucket
  const data = fixedDaily && extended ? extended : serie

  const config = useMemo(() => {
    const fmt = money ? fmtBRL : fmtInt
    const common = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          type: 'time',
          time: { unit: UNIT[effBucket], tooltipFormat: 'dd/MM/yyyy', displayFormats: { day: 'dd/MM', week: 'dd/MM', month: 'MMM/yy' } },
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkipPadding: 12 },
        },
        y: { beginAtZero: mode === 'line', ticks: { callback: fmtAxis }, grid: { color: 'rgba(37,40,35,.07)' } },
      },
    }
    if (mode === 'candle') {
      const candles = toOHLC(data, effBucket, field)
      return {
        type: 'candlestick',
        data: {
          datasets: [
            {
              label: title,
              data: candles,
              // velas finas e elegantes: largura limitada mesmo com poucas velas
              barPercentage: 0.8,
              categoryPercentage: 0.9,
              maxBarThickness: 14,
              borderWidth: 1.5,
              borderColors: { up: GREEN, down: RED, unchanged: '#5c615a' },
              backgroundColors: { up: 'rgba(79,125,66,.55)', down: 'rgba(186,32,32,.55)', unchanged: 'rgba(92,97,90,.5)' },
            },
          ],
        },
        options: {
          ...common,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (c) => {
                  const d = c.raw
                  const v = d.o > 0 ? ((d.c - d.o) / d.o) * 100 : 0
                  return [
                    `Anterior: ${fmt(d.o)}`,
                    `Atual: ${fmt(d.c)}`,
                    `Variação: ${v >= 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`,
                  ]
                },
              },
            },
          },
        },
      }
    }
    return {
      type: 'line',
      data: {
        datasets: [
          {
            label: title,
            data: sumBucket(data, effBucket, field),
            borderColor: GREEN,
            backgroundColor: 'rgba(79,125,66,.15)',
            fill: true,
            tension: 0.25,
            pointRadius: effBucket === 'day' ? 0 : 3,
            pointHoverRadius: 5,
            borderWidth: 2,
          },
        ],
      },
      options: {
        ...common,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmt(c.parsed.y) } } },
      },
    }
  }, [data, mode, effBucket, field, money, title])

  const total = useMemo(() => data.reduce((s, p) => s + (Number(p[field]) || 0), 0), [data, field])

  return (
    <Card
      title={title}
      subtitle={`${subtitle ?? ''}${subtitle ? ' · ' : ''}Total: ${money ? fmtBRL0(total) : fmtInt(total)}`}
      actions={
        <div className="flex flex-wrap gap-2">
          {!fixedDaily && <Segmented
            label="Agrupamento"
            value={effBucket}
            onChange={setBucket}
            options={[
              { value: 'day', label: 'Dia' },
              { value: 'week', label: 'Semana' },
              { value: 'month', label: 'Mês' },
            ]}
          />}
          <Segmented
            label="Tipo de gráfico"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'line', label: 'Linha' },
              { value: 'candle', label: 'Velas' },
            ]}
          />
        </div>
      }
    >
      {filters}
      {loading ? <Loading /> : <ChartCanvas config={config} height={height} label={`Gráfico de ${title}`} />}
      {mode === 'candle' && (
        <p className="mt-2 text-xs text-grafite-card/70">
          Cada vela compara o {effBucket === 'day' ? 'dia' : effBucket === 'week' ? 'semana' : 'mês'} com o anterior: verde = vendeu mais, vermelho = vendeu menos.
          {effBucket === 'day' && ' Dias sem venda não aparecem.'}
          {fixedDaily && ` Janela ampliada para exibir ao menos ${minCandles} velas.`}
        </p>
      )}
    </Card>
  )
}
