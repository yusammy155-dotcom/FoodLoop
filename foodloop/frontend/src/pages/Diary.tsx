import { useEffect, useRef, useState } from 'react'
import { api, CookingLog, Recipe } from '../api'
import { Button, Card, Modal, Tag, Toast } from '../components/ui'
import './page.css'
import './Diary.css'

export default function Diary() {
  const [list, setList] = useState<CookingLog[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [detail, setDetail] = useState<CookingLog | null>(null)
  const [toast, setToast] = useState('')
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 表单状态
  const [form, setForm] = useState({
    recipe_name: '', recipe_id: '', cooked_date: new Date().toISOString().slice(0, 10),
    rating: 5, comment: '',
  })

  const load = async () => {
    try {
      setList(await api.diaryList())
      setRecipes(await api.recommendRecipes({ limit: '30' }))
    } catch (e: any) { setToast(e.message) }
  }
  useEffect(() => { load() }, [])

  const submit = async () => {
    const fd = new FormData()
    fd.append('recipe_name', form.recipe_name)
    if (form.recipe_id) fd.append('recipe_id', form.recipe_id)
    fd.append('cooked_date', form.cooked_date)
    fd.append('rating', String(form.rating))
    fd.append('comment', form.comment)
    const file = fileRef.current?.files?.[0]
    if (file) fd.append('photo', file)

    try {
      const res = await api.diaryCreate(fd)
      if (res.error) { setToast(res.error); return }
      setToast(res.review || '已保存')
      setModalOpen(false)
      setPhotoPreview(null)
      setForm({ recipe_name: '', recipe_id: '', cooked_date: new Date().toISOString().slice(0, 10), rating: 5, comment: '' })
      load()
    } catch (e: any) { setToast(e.message) }
  }

  const del = async (it: CookingLog) => {
    if (!confirm(`删除「${it.recipe_name}」的明信片？`)) return
    try { await api.diaryDelete(it.id); setToast('已删除'); load() } catch (e: any) { setToast(e.message) }
  }

  return (
    <div className="fc-page">
      <h1>美食档案</h1>
      <p className="fc-subtitle">每一次烹饪，都值得被记住 · 共 {list.length} 张明信片</p>

      <Button onClick={() => setModalOpen(true)}>＋ 记录一次烹饪</Button>

      {list.length === 0 ? (
        <Card hover={false} className="diary-empty">
          <p className="placeholder">还没有明信片，点击上方按钮记录第一道菜吧。</p>
        </Card>
      ) : (
        <div className="postcard-grid" style={{ marginTop: 16 }}>
          {list.map(it => {
            const used = JSON.parse(it.ingredients_used || '[]') as { name: string; deducted: boolean }[]
            const usedCount = used.filter(u => u.deducted).length
            const total = used.length
            return (
              <div key={it.id} className="postcard">
                <div className="postcard__photo">
                  {it.photo_path
                    ? <img src={it.photo_path} alt={it.recipe_name} />
                    : <div className="postcard__placeholder">🍽</div>}
                </div>
                <div className="postcard__body">
                  <div className="postcard__title">{it.recipe_name}</div>
                  <div className="postcard__date">{it.cooked_date}</div>
                  <div className="postcard__rating">{'★'.repeat(it.rating)}{'☆'.repeat(5 - it.rating)}</div>
                  {it.comment && <div className="postcard__comment">"{it.comment}"</div>}
                  {total > 0 && (
                    <div className="postcard__util">食材利用：{usedCount}/{total} 种来自库存</div>
                  )}
                  <div style={{ marginTop: 8, display: 'flex', gap: 12 }}>
                    <button className="postcard__del" onClick={() => setDetail(it)}>查看详情</button>
                    <button className="postcard__del" onClick={() => del(it)}>删除</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title="记录一次烹饪"
        onClose={() => setModalOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setModalOpen(false)}>取消</Button>
          <Button onClick={submit}>生成明信片</Button>
        </>}
      >
        <div className="form-grid">
          <label>关联菜谱（可选）
            <select className="fc-select" value={form.recipe_id} onChange={e => {
              const opt = e.target.selectedOptions[0]
              setForm({ ...form, recipe_id: e.target.value, recipe_name: opt?.dataset.name || '' })
            }}>
              <option value="">不关联（手动记录）</option>
              {recipes.map(r => <option key={r.id} value={r.id} data-name={r.name}>{r.name}</option>)}
            </select>
          </label>
          <label>菜品名称
            <input className="fc-input" value={form.recipe_name} onChange={e => setForm({ ...form, recipe_name: e.target.value })} placeholder="选择菜谱后自动填充，也可手改" />
          </label>
          <label>烹饪日期
            <input className="fc-input" type="date" value={form.cooked_date} onChange={e => setForm({ ...form, cooked_date: e.target.value })} />
          </label>
          <label>评分
            <select className="fc-select" value={form.rating} onChange={e => setForm({ ...form, rating: parseInt(e.target.value) })}>
              <option value={1}>★ 1 星</option>
              <option value={2}>★★ 2 星</option>
              <option value={3}>★★★ 3 星</option>
              <option value={4}>★★★★ 4 星</option>
              <option value={5}>★★★★★ 5 星</option>
            </select>
          </label>
          <label style={{ gridColumn: '1 / -1' }}>个人感受
            <textarea className="fc-input" value={form.comment} onChange={e => setForm({ ...form, comment: e.target.value })} placeholder="今天的味道怎么样？" />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>菜品照片
            <input type="file" accept="image/*" ref={fileRef} onChange={e => {
              const f = e.target.files?.[0]
              if (f) setPhotoPreview(URL.createObjectURL(f))
            }} />
            {photoPreview && <img src={photoPreview} style={{ marginTop: 8, maxWidth: '100%', borderRadius: 8 }} />}
          </label>
        </div>
      </Modal>

      {/* 详情 Modal */}
      <Modal
        open={!!detail}
        title={detail?.recipe_name || ''}
        onClose={() => setDetail(null)}
      >
        {detail && (
          <div>
            {detail.photo_path
              ? <img src={detail.photo_path} style={{ width: '100%', borderRadius: 8, marginBottom: 12 }} />
              : <div style={{ height: 160, background: 'var(--color-peach)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 48, marginBottom: 12 }}>🍽</div>}
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.8 }}>
              <div>📅 烹饪日期：{detail.cooked_date}</div>
              <div>⭐ 评分：{'★'.repeat(detail.rating)}{'☆'.repeat(5 - detail.rating)}</div>
              {detail.comment && <div>💬 评价："{detail.comment}"</div>}
              <div>📊 食材利用：
                {JSON.parse(detail.ingredients_used || '[]').map((u: any, i: number) => (
                  <span key={i} style={{ marginLeft: 6, color: u.deducted ? 'var(--color-sage)' : 'var(--color-rose)' }}>
                    {u.name} {u.deducted ? '✓' : '✗'}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
