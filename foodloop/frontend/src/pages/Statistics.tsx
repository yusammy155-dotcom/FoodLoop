import { useEffect, useState } from 'react'
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, LineElement,
  PointElement, ArcElement, Tooltip, Legend,
} from 'chart.js'
import { Bar, Pie } from 'react-chartjs-2'
import { api, StatsData } from '../api'
import { Card, Tag } from '../components/ui'
import './page.css'

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, Tooltip, Legend)

const RANGES = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' },
  { key: 'year', label: '年' },
  { key: 'total', label: '总计' },
]

export default function Statistics() {
  const [data, setData] = useState<StatsData | null>(null)
  const [range, setRange] = useState('total')

  useEffect(() => {
    api.statsRange(range).then(setData).catch(console.error)
  }, [range])

  if (!data) return <div className="fc-page"><h1>数据分析</h1><p className="placeholder">加载中…</p></div>

  // 近 7 天趋势
  const trendData = {
    labels: data.trend_7d.map(t => t.date),
    datasets: [
      {
        label: '烹饪消耗',
        data: data.trend_7d.map(t => t.cooked),
        backgroundColor: '#9DAB82',
        borderRadius: 6,
      },
      {
        label: '过期浪费',
        data: data.trend_7d.map(t => t.wasted),
        backgroundColor: '#D7A8A6',
        borderRadius: 6,
      },
    ],
  }

  // 类别分布饼图：按固定类别顺序 + 固定颜色（蔬菜=鼠尾草绿、蛋奶=陶土红，其他按位置）
  const CAT_ORDER = ['蔬菜', '水果', '肉类', '水产', '蛋奶', '主食', '调味品', '其他']
  const CAT_COLORS: Record<string, string> = {
    '蔬菜': '#9DAB82',      // 鼠尾草绿
    '水果': '#F3D6B5',      // 燕麦黄
    '肉类': '#874838',      // 陶土红
    '水产': '#9BAEC6',      // 雾霾蓝
    '蛋奶': '#B65A4A',      // 深陶土红（与蔬菜互换后）
    '主食': '#E4CB91',      // 黄油
    '调味品': '#D7A8A6',    // 灰粉
    '其他': '#89766A',      // 灰棕
  }
  const catEntries = CAT_ORDER
    .filter(k => data.by_category[k])
    .map(k => [k, data.by_category[k]] as [string, any])
  const pieData = {
    labels: catEntries.map(([k]) => k),
    datasets: [{
      data: catEntries.map(([, v]) => v.cooked + v.wasted),
      backgroundColor: catEntries.map(([k]) => CAT_COLORS[k] || '#ccc'),
    }],
  }

  return (
    <div className="fc-page">
      <h1>数据分析</h1>
      <p className="fc-subtitle">所有数据来自真实的库存操作记录</p>

      <div className="range-tabs">
        {RANGES.map(r => (
          <button
            key={r.key}
            className={`range-tab ${range === r.key ? 'range-tab--active' : ''}`}
            onClick={() => setRange(r.key)}
          >{r.label}</button>
        ))}
      </div>

      <div className="fc-grid fc-grid--3">
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">利用率（{RANGES.find(r => r.key === range)?.label}）</div>
            <div className="stat-card__value" style={{ color: 'var(--color-success)' }}>{data.utilization}%</div>
            <div className="stat-card__hint">分子=烹饪消耗，分母=烹饪+过期</div>
          </div>
        </Card>
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">浪费次数（量）</div>
            <div className="stat-card__value" style={{ color: 'var(--color-danger)' }}>{data.wasted}</div>
            <div className="stat-card__hint">被丢弃的食材数量</div>
          </div>
        </Card>
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">估算浪费金额</div>
            <div className="stat-card__value">¥{data.estimated_loss_yuan}</div>
            <div className="stat-card__hint">按每单位 ¥5 估算</div>
          </div>
        </Card>
      </div>

      <div className="fc-grid fc-grid--2" style={{ marginTop: 16 }}>
        <Card>
          <h3 className="section-title">📈 近 7 天消耗趋势</h3>
          {data.trend_7d.every(t => t.cooked === 0 && t.wasted === 0) ? (
            <p className="placeholder">还没有消耗记录，去库存页删除食材或完成一次烹饪试试。</p>
          ) : (
            <Bar data={trendData} options={{ responsive: true, plugins: { legend: { position: 'bottom' } } }} />
          )}
        </Card>
        <Card>
          <h3 className="section-title">🍽 类别分布</h3>
          {catEntries.length === 0 ? (
            <p className="placeholder">暂无类别数据。</p>
          ) : (
            <Pie data={pieData} options={{ responsive: true, plugins: { legend: { position: 'bottom' } } }} />
          )}
        </Card>
      </div>

      <div className="fc-card" style={{ marginTop: 16, padding: 16 }}>
        <Tag tone="muted">口径说明</Tag>
        <p style={{ marginTop: 8, fontSize: 12, color: 'var(--color-text-secondary)' }}>
          利用率 = 烹饪消耗量 ÷（烹饪消耗量 + 过期丢弃量）× 100%。
          当前库存 {data.current_stock_count} 种。删除食材时若剩余天数 &lt; 0 会自动记为过期丢弃。
        </p>
      </div>
    </div>
  )
}
