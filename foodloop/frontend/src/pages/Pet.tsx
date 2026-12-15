import { useEffect, useState } from 'react'
import { api, PetState } from '../api'
import { Card, Tag } from '../components/ui'
import CatSvg from '../components/CatSvg'
import './page.css'

export default function Pet() {
  const [pet, setPet] = useState<PetState | null>(null)

  useEffect(() => {
    api.pet().then(setPet).catch(console.error)
  }, [])

  if (!pet) return <div className="fc-page"><h1>健身小猫</h1><p className="placeholder">加载中…</p></div>

  const energyColor = pet.energy >= 80 ? 'var(--color-sage)' :
                     pet.energy >= 50 ? 'var(--color-butter)' :
                     pet.energy >= 25 ? 'var(--color-peach)' : 'var(--color-rose)'

  return (
    <div className="fc-page">
      <h1>健身小猫</h1>
      <p className="fc-subtitle">你的食材管理伙伴 · 当前 {pet.mood}</p>

      <div className="fc-grid fc-grid--2">
        <Card className="pet-card">
          <CatSvg mood={pet.mood} />
          <h3 style={{ marginTop: 12, fontSize: 18 }}>Lucky · {pet.mood}</h3>
          <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>等级 {pet.level} · 经验 {pet.xp_in_level}/100</p>
          <div style={{ marginTop: 12, height: 8, background: 'var(--color-background)', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ width: `${pet.xp_in_level}%`, height: '100%', background: 'var(--color-primary)' }} />
          </div>
        </Card>

        <div className="fc-grid" style={{ gap: 16 }}>
          <Card>
            <div className="section-head">
              <h3 className="section-title">活力值</h3>
              <Tag tone={pet.energy >= 50 ? 'default' : pet.energy >= 25 ? 'warn' : 'danger'}>{pet.energy}/100</Tag>
            </div>
            <div style={{ height: 10, background: 'var(--color-background)', borderRadius: 5, overflow: 'hidden' }}>
              <div style={{ width: `${pet.energy}%`, height: '100%', background: energyColor }} />
            </div>
          </Card>

          <Card>
            <h3 className="section-title">💡 状态原因</h3>
            <ul style={{ fontSize: 13, color: 'var(--color-text-secondary)', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {pet.reasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </Card>

          <Card>
            <h3 className="section-title">🎯 行为规则</h3>
            <ul style={{ fontSize: 12, color: 'var(--color-text-secondary)', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <li>• 及时消耗临期食材 → 小猫获得经验</li>
              <li>• 食材过期被丢弃 → 小猫活力降低</li>
              <li>• 库存新鲜食材越多 → 小猫越健康</li>
              <li>• 每 100 经验升 1 级</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
