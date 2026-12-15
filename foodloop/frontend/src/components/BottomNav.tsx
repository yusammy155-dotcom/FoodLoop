import { NavLink } from 'react-router-dom'
import './BottomNav.css'

const ITEMS = [
  { to: '/', label: '首页', icon: '🏠' },
  { to: '/inventory', label: '库存', icon: '🥬' },
  { to: '/recipes', label: '菜谱', icon: '🍳' },
  { to: '/shopping', label: '采购', icon: '🛒' },
  { to: '/diary', label: '档案', icon: '📮' },
]

export default function BottomNav() {
  return (
    <nav className="bottom-nav">
      {ITEMS.map(item => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            'bottom-nav__item' + (isActive ? ' bottom-nav__item--active' : '')
          }
        >
          <span className="bottom-nav__icon">{item.icon}</span>
          <span className="bottom-nav__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
