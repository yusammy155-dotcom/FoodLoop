import { useEffect, useState } from 'react'
import { api, Recipe } from '../api'
import { Button, Card, Modal, Tag, Toast } from '../components/ui'
import './page.css'
import './Recipes.css'

const CATEGORIES = ['家常菜', '素菜', '硬菜', '主食', '汤', '凉菜']

const scoreColor = (s: number) =>
  s >= 80 ? 'var(--color-sage)' : s >= 50 ? 'var(--color-butter)' : s >= 25 ? 'var(--color-peach)' : 'var(--color-rose)'

export default function Recipes() {
  const [list, setList] = useState<Recipe[]>([])
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [category, setCategory] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [toast, setToast] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [calorieOpen, setCalorieOpen] = useState(false)
  const [form, setForm] = useState({
    name: '', category: '家常菜', taste: '咸鲜', difficulty: 1, cooking_time: 15, steps: '',
  })
  const [ingRows, setIngRows] = useState([{ name: '', qty: 1, unit: '份' }])

  const load = async () => {
    try {
      const res = await api.recommendRecipes({
        ...(category && { category }),
        ...(difficulty && { difficulty }),
      })
      setList(res)
    } catch (e: any) { setToast(e.message) }
  }

  // 搜索防抖 300ms
  useEffect(() => {
    if (!searchInput.trim()) {
      setSearchResults([])
      return
    }
    const t = setTimeout(async () => {
      try { setSearchResults(await api.recipesSearch(searchInput)) } catch (e: any) { setToast(e.message) }
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  useEffect(() => { load() }, [category, difficulty])

  const addToShopping = async (r: Recipe) => {
    try {
      const res = await api.addRecipeToShopping(r.id)
      if (res.added.length === 0) {
        setToast('食材已齐全，无需采购')
      } else {
        setToast(`已加入 ${res.added.length} 种食材到采购清单`)
      }
      load()
    } catch (e: any) { setToast(e.message) }
  }

  const submitCustom = async () => {
    if (!form.name.trim()) { setToast('请填写菜名'); return }
    const validRows = ingRows.filter(r => r.name.trim())
    if (validRows.length === 0) { setToast('至少填 1 个食材'); return }
    try {
      await api.createRecipe({
        ...form,
        ingredients: validRows.map(r => [r.name, r.qty, r.unit]),
      })
      setToast(`已添加自定义菜谱「${form.name}」`)
      setModalOpen(false)
      setForm({ name: '', category: '家常菜', taste: '咸鲜', difficulty: 1, cooking_time: 15, steps: '' })
      setIngRows([{ name: '', qty: 1, unit: '份' }])
      load()
    } catch (e: any) { setToast(e.message) }
  }

  return (
    <div className="fc-page">
      <h1>菜谱推荐</h1>
      <p className="fc-subtitle">基于当前库存智能匹配 · 共 {list.length} 道</p>

      <div className="toolbar">
        <input
          className="fc-input" placeholder="🔍 输入食材或菜名，多个用空格分隔（如：番茄 鸡蛋）"
          value={searchInput} onChange={e => setSearchInput(e.target.value)}
          style={{ flex: 1, minWidth: 240 }}
        />
        <select className="fc-select" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">全部类别</option>
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="fc-select" value={difficulty} onChange={e => setDifficulty(e.target.value)}>
          <option value="">全部难度</option>
          <option value="1">★ 简单</option>
          <option value="2">★★ 中等</option>
          <option value="3">★★★ 复杂</option>
        </select>
        <Button onClick={() => setModalOpen(true)}>＋ 自定义菜谱</Button>
      </div>

      {searchResults.length > 0 && (
        <>
          <h3 style={{ marginTop: 20, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            🔍 搜索结果（{searchResults.length} 道）
          </h3>
          <div className="fc-grid fc-grid--2" style={{ marginTop: 12 }}>
            {searchResults.map(r => (
              <Card key={r.id} className="recipe-card">
                <div className="recipe-card__head">
                  <div>
                    <div className="recipe-card__name">{r.name}</div>
                    <div className="recipe-card__meta">
                      <Tag tone="muted">{r.category}</Tag>
                      <Tag tone="blue">{r.taste}</Tag>
                      <Tag tone="peach">{'★'.repeat(r.difficulty)}</Tag>
                      <Tag tone="muted">⏱ {r.cooking_time} min</Tag>
                    </div>
                  </div>
                  <div className="recipe-card__score" style={{ background: 'var(--color-blue)' }}>
                    {r.relevance}%
                  </div>
                </div>
                <div className="recipe-card__ingredients">
                  {r.ingredients.map(([name, qty, unit]: any, i: number) => (
                    <span key={i} className="ingredient-tag">{name} {qty}{unit}</span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          <h3 style={{ marginTop: 24, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            📋 智能推荐（按库存匹配）
          </h3>
        </>
      )}

      <div className="fc-grid fc-grid--2" style={{ marginTop: 16 }}>
        {list.map(r => (
          <Card key={r.id} className="recipe-card">
            <div className="recipe-card__head">
              <div>
                <div className="recipe-card__name">{r.name}</div>
                <div className="recipe-card__meta">
                  <Tag tone="muted">{r.category}</Tag>
                  <Tag tone="blue">{r.taste}</Tag>
                  <Tag tone="peach">{'★'.repeat(r.difficulty)}</Tag>
                  <Tag tone="muted">⏱ {r.cooking_time} min</Tag>
                </div>
              </div>
              <div className="recipe-card__score" style={{ background: scoreColor(r.score) }}>
                {r.score} 分
              </div>
            </div>
            <p className="recipe-card__reason">💡 {r.reason}</p>
            <div className="recipe-card__ingredients">
              {r.ingredients.map(([name, qty, unit], i) => (
                <span key={i} className="ingredient-tag">{name} {qty}{unit}</span>
              ))}
            </div>
            {r.missing.length > 0 && (
              <div className="recipe-card__missing">
                缺：{r.missing.map(m => `${m.name} ${m.need}${m.unit}`).join('、')}
              </div>
            )}
            <div className="recipe-card__actions">
              <Button size="sm" onClick={() => addToShopping(r)}>
                🛒 加入采购清单
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCalorieOpen(true)}>
                🔥 查热量
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* 自定义菜谱 Modal */}
      <Modal
        open={modalOpen}
        title="自定义菜谱"
        onClose={() => setModalOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setModalOpen(false)}>取消</Button>
          <Button onClick={submitCustom}>保存菜谱</Button>
        </>}
      >
        <div className="form-grid">
          <label style={{ gridColumn: '1 / -1' }}>菜名
            <input className="fc-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="例如：我的拿手炒饭" />
          </label>
          <label>类别
            <select className="fc-select" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>口味
            <input className="fc-input" value={form.taste} onChange={e => setForm({ ...form, taste: e.target.value })} />
          </label>
          <label>难度
            <select className="fc-select" value={form.difficulty} onChange={e => setForm({ ...form, difficulty: parseInt(e.target.value) })}>
              <option value={1}>★ 简单</option>
              <option value={2}>★★ 中等</option>
              <option value={3}>★★★ 复杂</option>
            </select>
          </label>
          <label>烹饪时间（分钟）
            <input className="fc-input" type="number" value={form.cooking_time} onChange={e => setForm({ ...form, cooking_time: parseInt(e.target.value) || 0 })} />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>食材（每行一个）
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {ingRows.map((r, i) => (
                <div key={i} style={{ display: 'flex', gap: 6 }}>
                  <input className="fc-input" placeholder="食材名" value={r.name} onChange={e => {
                    const next = [...ingRows]; next[i] = { ...r, name: e.target.value }; setIngRows(next)
                  }} />
                  <input className="fc-input" type="number" style={{ width: 80 }} value={r.qty} onChange={e => {
                    const next = [...ingRows]; next[i] = { ...r, qty: parseFloat(e.target.value) || 0 }; setIngRows(next)
                  }} />
                  <input className="fc-input" style={{ width: 70 }} value={r.unit} onChange={e => {
                    const next = [...ingRows]; next[i] = { ...r, unit: e.target.value }; setIngRows(next)
                  }} />
                  <Button variant="ghost" size="sm" onClick={() => setIngRows(ingRows.filter((_, idx) => idx !== i))}>×</Button>
                </div>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setIngRows([...ingRows, { name: '', qty: 1, unit: '份' }])}>+ 添加食材</Button>
            </div>
          </label>
          <label style={{ gridColumn: '1 / -1' }}>做法（可选）
            <textarea className="fc-input" value={form.steps} onChange={e => setForm({ ...form, steps: e.target.value })} placeholder="简单描述步骤" />
          </label>
        </div>
      </Modal>

      {/* 热量查询 Modal（嵌入 lazytools） */}
      <Modal
        open={calorieOpen}
        title="🔥 食物热量查询"
        onClose={() => setCalorieOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setCalorieOpen(false)}>关闭</Button>
          <Button onClick={() => window.open('https://lazytools.com.cn/tool/calories.html', '_blank')}>
            在新窗口打开
          </Button>
        </>}
      >
        <div style={{ width: '100%', height: 480, border: '1px solid var(--color-border)', borderRadius: 8, overflow: 'hidden' }}>
          <iframe
            src="https://lazytools.com.cn/tool/calories.html"
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="食物热量查询"
          />
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 8 }}>
          数据来自 lazytools.com.cn · 如无法显示，请点"在新窗口打开"
        </p>
      </Modal>

      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
