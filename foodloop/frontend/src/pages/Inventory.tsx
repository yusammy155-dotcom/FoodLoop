import { useEffect, useMemo, useState } from 'react'
import { api, Ingredient } from '../api'
import { Button, Card, Modal, Tag, Toast } from '../components/ui'
import './page.css'

const CATEGORIES = ['蔬菜', '水果', '肉类', '水产', '蛋奶', '主食', '调味品', '其他']
const LOCATIONS = ['冷藏', '冷冻', '常温']

const emptyForm = {
  name: '', category: '蔬菜', quantity: 1, unit: '份',
  purchase_date: new Date().toISOString().slice(0, 10),
  expiry_date: '',   // 留空表示让后端按类别建议
  storage_location: '', // 留空表示让后端按类别建议
}

const toneOf = (s: string) =>
  s === '已过期' ? 'danger' : s === '临期' || s === '即将临期' ? 'warn' : 'default'

export default function Inventory() {
  const [items, setItems] = useState<Ingredient[]>([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState('')
  const [sortBy, setSortBy] = useState('purchase_date')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Ingredient | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [suggest, setSuggest] = useState<{ shelf_days: number; expiry_date: string; storage_location: string } | null>(null)
  const [toast, setToast] = useState('')

  const load = async () => {
    try {
      const list = await api.listIngredients({
        ...(search && { search }),
        ...(category && { category }),
        ...(location && { storage_location: location }),
        sort_by: sortBy,
      })
      setItems(list)
    } catch (e: any) { setToast(e.message) }
  }

  useEffect(() => { load() }, [search, category, location, sortBy])

  // 切换类别时自动拉建议
  useEffect(() => {
    if (!modalOpen) return
    api.suggest(form.category).then(setSuggest).catch(() => setSuggest(null))
  }, [form.category, modalOpen])

  const openAdd = () => {
    setEditing(null)
    setForm({ ...emptyForm, expiry_date: '', storage_location: '' })
    setModalOpen(true)
  }
  const openEdit = (it: Ingredient) => {
    setEditing(it)
    setForm({
      name: it.name, category: it.category, quantity: it.quantity, unit: it.unit,
      purchase_date: it.purchase_date, expiry_date: it.expiry_date,
      storage_location: it.storage_location,
    })
    setModalOpen(true)
  }

  const submit = async () => {
    try {
      // 只传非空字段给后端（空的让后端自动建议）
      const payload: any = {
        name: form.name, category: form.category, quantity: form.quantity, unit: form.unit,
        purchase_date: form.purchase_date,
      }
      if (form.expiry_date) payload.expiry_date = form.expiry_date
      if (form.storage_location) payload.storage_location = form.storage_location

      if (editing) {
        await api.updateIngredient(editing.id, payload)
        setToast('已保存修改')
      } else {
        await api.createIngredient(payload)
        setToast('已添加到库存')
      }
      setModalOpen(false)
      load()
    } catch (e: any) { setToast(e.message) }
  }

  const eat = async (it: Ingredient) => {
    try {
      const r = await api.eatIngredient(it.id)
      setToast(`已吃掉「${it.name}」· ${r.effect}`)
      load()
    } catch (e: any) { setToast(e.message) }
  }
  const discard = async (it: Ingredient) => {
    if (!confirm(`确定要扔掉「${it.name}」？小猫会难过的。`)) return
    try {
      const r = await api.discardIngredient(it.id)
      setToast(`已扔掉「${it.name}」· ${r.effect}`)
      load()
    } catch (e: any) { setToast(e.message) }
  }

  const changeQty = async (it: Ingredient, delta: number) => {
    const next = Math.max(0, it.quantity + delta)
    try {
      await api.patchQuantity(it.id, next)
      load()
    } catch (e: any) { setToast(e.message) }
  }

  const count = useMemo(() => items.length, [items])

  return (
    <div className="fc-page">
      <h1>食材库存</h1>
      <p className="fc-subtitle">共 {count} 条记录 · 只需填购买日期，系统按类别推荐保质期与位置</p>

      <div className="toolbar">
        <input
          className="fc-input" placeholder="🔍 搜索食材名称…"
          value={search} onChange={e => setSearch(e.target.value)}
        />
        <select className="fc-select" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">全部分类</option>
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="fc-select" value={location} onChange={e => setLocation(e.target.value)}>
          <option value="">全部位置</option>
          {LOCATIONS.map(l => <option key={l}>{l}</option>)}
        </select>
        <select className="fc-select" value={sortBy} onChange={e => setSortBy(e.target.value)}>
          <option value="purchase_date">按购买日期</option>
          <option value="expiry_date">按保质期</option>
          <option value="name">按名称</option>
        </select>
        <Button onClick={openAdd}>+ 新增食材</Button>
      </div>

      <div className="fc-grid fc-grid--3" style={{ marginTop: 16 }}>
        {items.map(it => (
          <Card key={it.id} className="ingredient-card">
            <div className="ingredient-card__head">
              <div>
                <div className="ingredient-card__name">{it.name}</div>
                <Tag tone="muted">{it.category}</Tag>
              </div>
              <Tag tone={toneOf(it.status)}>{it.status}</Tag>
            </div>
            <div className="ingredient-card__meta">
              <div>数量：<b>{it.quantity} {it.unit}</b></div>
              <div>剩余：{it.days_left > 0 ? `${it.days_left} 天` : it.days_left === 0 ? '今天到期' : `已过期 ${-it.days_left} 天`}</div>
              <div>购买：{it.purchase_date}</div>
              <div>期限：{it.expiry_date}</div>
              <div>位置：{it.storage_location}</div>
            </div>
            <div className="ingredient-card__actions">
              <button className="qty-btn" onClick={() => changeQty(it, -1)}>−</button>
              <button className="qty-btn" onClick={() => changeQty(it, 1)}>+</button>
              <Button variant="ghost" size="sm" onClick={() => openEdit(it)}>编辑</Button>
              <Button size="sm" onClick={() => eat(it)}>😋 吃掉</Button>
              <Button variant="ghost" size="sm" onClick={() => discard(it)}>🗑 扔掉</Button>
            </div>
          </Card>
        ))}
      </div>

      {count === 0 && (
        <Card hover={false} className="diary-empty">
          <p className="placeholder">暂无食材，点击右上角"+ 新增食材"开始录入吧。</p>
        </Card>
      )}

      <Modal
        open={modalOpen}
        title={editing ? '编辑食材' : '新增食材'}
        onClose={() => setModalOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setModalOpen(false)}>取消</Button>
          <Button onClick={submit}>保存</Button>
        </>}
      >
        <div className="form-grid">
          <label>名称
            <input className="fc-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>分类
            <select className="fc-select" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>数量
            <input className="fc-input" type="number" min="0" step="0.1" value={form.quantity}
              onChange={e => setForm({ ...form, quantity: parseFloat(e.target.value) || 0 })} />
          </label>
          <label>单位
            <input className="fc-input" value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>购买日期（默认今天）
            <input className="fc-input" type="date" value={form.purchase_date}
              onChange={e => setForm({ ...form, purchase_date: e.target.value })} />
          </label>

          {suggest && !editing && (
            <div className="suggest-hint" style={{ gridColumn: '1 / -1' }}>
              💡 按「{form.category}」类经验：建议保质期 {suggest.shelf_days} 天（{suggest.expiry_date}）、储存位置 {suggest.storage_location}
            </div>
          )}

          <label>建议使用期限（可改）
            <input className="fc-input" type="date" value={form.expiry_date}
              placeholder={suggest?.expiry_date || ''}
              onChange={e => setForm({ ...form, expiry_date: e.target.value })} />
          </label>
          <label>储存位置（可改）
            <select className="fc-select" value={form.storage_location} onChange={e => setForm({ ...form, storage_location: e.target.value })}>
              <option value="">按建议（{suggest?.storage_location || '冷藏'}）</option>
              {LOCATIONS.map(l => <option key={l}>{l}</option>)}
            </select>
          </label>
        </div>
      </Modal>

      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
