import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, Ingredient, PetState, Recipe, CookingLog } from '../api'
import { Card, Tag } from '../components/ui'
import './page.css'

const toneOf = (s: string) =>
  s === '已过期' ? 'danger' : s === '临期' || s === '即将临期' ? 'warn' : 'default'

export default function Dashboard() {
  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
  })
  const [total, setTotal] = useState<number | null>(null)
  const [near, setNear] = useState<number | null>(null)
  const [pending, setPending] = useState<number>(0)
  const [nearItems, setNearItems] = useState<Ingredient[]>([])
  const [pet, setPet] = useState<PetState | null>(null)
  const [topRecipes, setTopRecipes] = useState<Recipe[]>([])
  const [recentCooks, setRecentCooks] = useState<CookingLog[]>([])

  useEffect(() => {
    (async () => {
      try {
        const s = await api.ingredientStats()
        setTotal(s.total)
        setNear(s.near_expiring)
        const list = await api.listIngredients({ sort_by: 'expiry_date' })
        setNearItems(list.filter(x => x.status !== '正常').slice(0, 5))
        setPet(await api.pet())
        const shop = await api.shoppingList()
        setPending(shop.filter(x => !x.checked).length)
        const recipes = await api.recommendRecipes({ limit: '3' })
        setTopRecipes(recipes)
        const cooks = await api.diaryList()
        setRecentCooks(cooks.slice(0, 3))
      } catch { /* 后端未启动时静默 */ }
    })()
  }, [])

  return (
    <div className="fc-page">
      <h1>你好，欢迎使用 FoodLoop 👋</h1>
      <p className="fc-subtitle">{today} · 让每一餐都有计划</p>

      <div className="fc-grid fc-grid--3">
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">库存食材总数</div>
            <div className="stat-card__value">{total ?? '--'}</div>
            <div className="stat-card__hint">来自库存管理模块</div>
          </div>
        </Card>
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">临期食材</div>
            <div className="stat-card__value" style={{ color: 'var(--color-warning)' }}>{near ?? '--'}</div>
            <div className="stat-card__hint">来自临期预警模块</div>
          </div>
        </Card>
        <Card>
          <div className="stat-card">
            <div className="stat-card__label">待采购</div>
            <div className="stat-card__value" style={{ color: 'var(--color-primary)' }}>{pending}</div>
            <div className="stat-card__hint">来自采购清单</div>
          </div>
        </Card>
      </div>

      <div className="fc-grid fc-grid--2" style={{ marginTop: 16 }}>
        <Card>
          <div className="section-head">
            <h3 className="section-title">⚠️ 临期食材提醒</h3>
            <Tag tone="warn">即将到期</Tag>
          </div>
          {nearItems.length === 0 ? (
            <p className="placeholder">当前没有临期食材，太好了！</p>
          ) : (
            <ul className="near-list">
              {nearItems.map(x => (
                <li key={x.id} className="near-list__item">
                  <span>{x.name}</span>
                  <Tag tone={toneOf(x.status)}>{x.status} · 剩 {x.days_left} 天</Tag>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <div className="section-head">
            <h3 className="section-title">🍳 今日推荐菜谱</h3>
            <Tag tone="peach">智能匹配</Tag>
          </div>
          {topRecipes.length === 0 ? (
            <p className="placeholder">暂无推荐，先添加食材试试。</p>
          ) : (
            <ul className="near-list">
              {topRecipes.map(r => (
                <li key={r.id} className="near-list__item">
                  <span>{r.name}</span>
                  <Tag tone="default">{r.score} 分</Tag>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="fc-grid fc-grid--2" style={{ marginTop: 16 }}>
        <Card>
          <div className="section-head">
            <h3 className="section-title">🐱 健身小猫</h3>
            <Tag tone={pet && pet.energy >= 50 ? 'default' : 'warn'}>{pet?.mood ?? '加载中'}</Tag>
          </div>
          {pet ? (
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              <div>活力 {pet.energy}/100 · 等级 {pet.level}</div>
              <div style={{ marginTop: 4 }}>{pet.reasons[0]}</div>
              <Link to="/pet" style={{ fontSize: 12, marginTop: 6, display: 'inline-block' }}>查看详情 →</Link>
            </div>
          ) : <p className="placeholder">加载中…</p>}
        </Card>
        <Card>
          <div className="section-head">
            <h3 className="section-title">📮 最近烹饪记录</h3>
            <Tag tone="blue">明信片</Tag>
          </div>
          {recentCooks.length === 0 ? (
            <p className="placeholder">还没有烹饪记录，去菜谱页试试吧。</p>
          ) : (
            <ul className="near-list">
              {recentCooks.map(c => (
                <li key={c.id} className="near-list__item">
                  <span>{c.recipe_name}</span>
                  <Tag tone="muted">{c.cooked_date}</Tag>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mobile-shortcut">
        <Link to="/statistics" className="mobile-shortcut__item">📊 数据分析</Link>
        <Link to="/pet" className="mobile-shortcut__item">🐱 我的小猫</Link>
      </div>
    </div>
  )
}
