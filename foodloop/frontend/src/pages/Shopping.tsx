import { useEffect, useState } from 'react'
import { api, ShoppingItem } from '../api'
import { Button, Card, Tag, Toast } from '../components/ui'
import './page.css'
import './Shopping.css'

export default function Shopping() {
  const [items, setItems] = useState<ShoppingItem[]>([])
  const [toast, setToast] = useState('')

  const load = async () => {
    try { setItems(await api.shoppingList()) } catch (e: any) { setToast(e.message) }
  }
  useEffect(() => { load() }, [])

  const pending = items.filter(x => !x.checked)
  const done = items.filter(x => x.checked)

  const toggle = async (it: ShoppingItem) => {
    try { await api.toggleShopping(it.id); load() } catch (e: any) { setToast(e.message) }
  }
  const del = async (it: ShoppingItem) => {
    try { await api.deleteShopping(it.id); setToast('已移除'); load() } catch (e: any) { setToast(e.message) }
  }
  const changeQty = async (it: ShoppingItem, q: number) => {
    try { await api.updateShoppingQty(it.id, Math.max(0, q)); load() } catch (e: any) { setToast(e.message) }
  }
  const checkIn = async () => {
    try {
      const res = await api.checkIn()
      setToast(`已入库 ${res.count} 种食材`)
      load()
    } catch (e: any) { setToast(e.message) }
  }

  return (
    <div className="fc-page">
      <h1>采购清单</h1>
      <p className="fc-subtitle">待买 {pending.length} 项 · 已勾选 {done.length} 项</p>

      {done.length > 0 && (
        <Button onClick={checkIn} style={{ marginBottom: 16 }}>
          ✅ 一键将已勾选项入库
        </Button>
      )}

      <div className="fc-grid fc-grid--2">
        <Card>
          <div className="section-head">
            <h3 className="section-title">📋 待购买</h3>
            <Tag>{pending.length} 项</Tag>
          </div>
          {pending.length === 0 && <p className="placeholder">清单为空，去菜谱页选菜吧。</p>}
          <ul className="shop-list">
            {pending.map(it => (
              <li key={it.id} className="shop-list__item">
                <label className="shop-list__check" onClick={() => toggle(it)}>
                  <input type="checkbox" onChange={() => {}} checked={false} />
                </label>
                <div className="shop-list__info">
                  <div className="shop-list__name">{it.name}</div>
                  <div className="shop-list__source">来源：{it.source_recipe || '手动添加'}</div>
                </div>
                <div className="shop-list__qty">
                  <button className="qty-btn" onClick={() => changeQty(it, it.quantity - 1)}>−</button>
                  <span>{it.quantity} {it.unit}</span>
                  <button className="qty-btn" onClick={() => changeQty(it, it.quantity + 1)}>＋</button>
                </div>
                <Button variant="ghost" size="sm" onClick={() => del(it)}>删除</Button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="section-head">
            <h3 className="section-title">✅ 已购买</h3>
            <Tag tone="muted">{done.length} 项</Tag>
          </div>
          {done.length === 0 && <p className="placeholder">勾完会移到这里。</p>}
          <ul className="shop-list">
            {done.map(it => (
              <li key={it.id} className="shop-list__item shop-list__item--done">
                <label className="shop-list__check" onClick={() => toggle(it)}>
                  <input type="checkbox" onChange={() => {}} checked={true} readOnly />
                </label>
                <div className="shop-list__info">
                  <div className="shop-list__name">{it.name}</div>
                  <div className="shop-list__source">{it.quantity} {it.unit}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
