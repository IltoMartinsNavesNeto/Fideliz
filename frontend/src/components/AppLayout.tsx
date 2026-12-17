import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  isHighlighted?: boolean;
  roles?: string[];
}

const customerNavItems: NavItem[] = [
  { path: '/cliente', label: 'Cartões', icon: '💳' },
  { path: '/cliente/explorar', label: 'Explorar', icon: '🔎' },
  { path: '/cliente/meu-qr', label: 'Meu QR', icon: '▦', isHighlighted: true },
  { path: '/cliente/novidades', label: 'Novidades', icon: '🔔' },
  { path: '/cliente/perfil', label: 'Perfil', icon: '👤' },
];

const businessNavItems: NavItem[] = [
  { path: '/empresa', label: 'Painel', icon: '📊', roles: ['owner', 'manager'] },
  { path: '/empresa/dar-selo', label: 'Dar selo', icon: '✚', isHighlighted: true },
  { path: '/empresa/programa', label: 'Recompensas', icon: '🎁', roles: ['owner', 'manager'] },
  { path: '/empresa/eventos', label: 'Eventos', icon: '🎉', roles: ['owner', 'manager'] },
  { path: '/empresa/ajustes', label: 'Ajustes', icon: '⚙️' },
];

export function AppLayout() {
  const { user } = useAuth();
  const navItems = user?.accountType === 'business' ? businessNavItems : customerNavItems;
  const visibleItems = navItems.filter((item) => !item.roles || (user?.businessRole && item.roles.includes(user.businessRole)));

  return (
    <>
      <main>
        <Outlet />
      </main>
      <nav className="bottom-nav" aria-label="Navegação principal">
        {visibleItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/cliente' || item.path === '/empresa'}
            className={`bottom-nav__item${item.isHighlighted ? ' bottom-nav__item--highlight' : ''}`}
          >
            <span className="bottom-nav__icon" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
