import { BadgeDollarSign, Beef, LogOut, MessageCircle, Tag, Target } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../services/auth.jsx'

const NAV = [
  { to: '/', label: 'Comissão', icon: BadgeDollarSign, end: true },
  { to: '/metas', label: 'Metas', icon: Target },
  { to: '/marcas', label: 'Marcas', icon: Tag },
  { to: '/produtos', label: 'Proteína × Mix', icon: Beef },
  { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const { search, pathname } = useLocation()

  return (
    <div className="min-h-screen">
      <div className="h-1.5 bg-faixa-tricolor" aria-hidden />
      <header className="bg-grafite text-marfim">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <div className="font-display text-xl font-semibold tracking-tight">
            Comarca <span className="text-sm font-normal text-erva-300">· Comissão & Marcas · Distribuidora Riograndense</span>
          </div>
          <nav aria-label="Principal" className="order-last flex w-full flex-wrap gap-1 text-sm md:order-none md:w-auto">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={{ pathname: to, search }}
                end={end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                    isActive || (to === '/' && pathname.startsWith('/vendedores'))
                      ? 'bg-campeiro-600 text-marfim'
                      : 'text-marfim/80 hover:bg-grafite-card'
                  }`
                }
              >
                <Icon size={16} aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-marfim/70">{user?.usuario || user?.nome}</span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-marfim/80 hover:bg-grafite-card"
            >
              <LogOut size={16} aria-hidden /> Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
