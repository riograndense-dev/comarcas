import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  TimeScale,
  Tooltip,
} from 'chart.js'
import {
  CandlestickController,
  CandlestickElement,
} from 'chartjs-chart-financial'
import 'chartjs-adapter-luxon'

Chart.register(
  ArcElement, BarController, BarElement, CategoryScale, DoughnutController,
  Filler, Legend, LineController, LineElement, LinearScale, PointElement,
  TimeScale, Tooltip, CandlestickController, CandlestickElement,
)

Chart.defaults.font.family = '"Work Sans", Arial, sans-serif'
Chart.defaults.color = '#343831'
Chart.defaults.maintainAspectRatio = false
