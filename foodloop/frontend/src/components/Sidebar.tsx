import { NavLink } from 'react-router-dom'
import './Sidebar.css'

const NAV_ITEMS = [
  { to: '/', label: '首页', icon: '🏠' },
  { to: '/inventory', label: '食材库存', icon: '🥬' },
  { to: '/recipes', label: '菜谱推荐', icon: '🍳' },
  { to: '/shopping', label: '采购清单', icon: '🛒' },
  { to: '/statistics', label: '数据分析', icon: '📊' },
  { to: '/pet', label: '健身小猫', icon: '🐱' },
  { to: '/diary', label: '美食档案', icon: '📮' },
]

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="sidebar__logo">🍲</div>
        <div className="sidebar__title-wrap">
          <span className="sidebar__title">FoodLoop</span>
          <span className="sidebar__subtitle">食材管理 · 饮食规划</span>
        </div>
      </div>
      <nav className="sidebar__nav">
        {NAV_ITEMS.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              'sidebar__item' + (isActive ? ' sidebar__item--active' : '')
            }
          >
            <span className="sidebar__icon">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar__footer">v0.1 · 课程实践项目</div>
    </aside>
  )
}
