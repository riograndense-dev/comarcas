import { Chart } from 'chart.js'
import { useEffect, useRef } from 'react'

/** Wrapper fino do Chart.js: recria o grafico quando `config` (memoizado) muda. */
export default function ChartCanvas({ config, height = 280, label }) {
  const ref = useRef(null)

  useEffect(() => {
    const chart = new Chart(ref.current, config)
    return () => chart.destroy()
  }, [config])

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={ref} role="img" aria-label={label} />
    </div>
  )
}
