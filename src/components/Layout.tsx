import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { listTenants } from '../api/tenants';
import { useAuth } from '../context/AuthContext';
import {
  BrandMark,
  IconOnCall,
  IconOverview,
  IconPolicies,
  IconServices,
  IconSignOut,
  IconStaff,
} from './icons';

/** Initials for the avatar. The token carries an email and nothing else to work from. */
function initialsOf(email: string): string {
  const local = email.split('@')[0] ?? '';
  const parts = local.split(/[._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : local.slice(0, 2);
  return letters.toUpperCase();
}

export function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const [tenantName, setTenantName] = useState<string | null>(null);

  useEffect(() => {
    // The badge beside the product name should say which customer's data is on screen, so
    // it reads the tenant rather than hardcoding one. A failure leaves it blank: an empty
    // badge is honest, a wrong tenant name is not.
    listTenants()
      .then((tenants) => setTenantName(tenants[0]?.name ?? null))
      .catch(() => setTenantName(null));
  }, []);

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">AlertHub</span>
          {tenantName && <span className="tag">{tenantName}</span>}
        </div>

        <div className="nav-group">
          <div className="nav-heading">Operate</div>
          <NavLink to="/overview" className="nav-item">
            <IconOverview />
            Overview
          </NavLink>
          <NavLink to="/services" className="nav-item">
            <IconServices />
            Services
          </NavLink>
        </div>

        <div className="nav-group">
          <div className="nav-heading">Configure</div>
          <NavLink to="/on-call" className="nav-item">
            <IconOnCall />
            On-call
          </NavLink>
          <NavLink to="/escalation-policies" className="nav-item">
            <IconPolicies />
            Escalation policies
          </NavLink>
          {isAdmin && (
            <NavLink to="/staff" className="nav-item">
              <IconStaff />
              Staff
              <span className="tag">Admin</span>
            </NavLink>
          )}
        </div>

        <div className="sidebar-foot">
          <div className="app-user">
            <span className="avatar">{user ? initialsOf(user.email) : '?'}</span>
            <span>
              <span className="app-user-email">{user?.email}</span>
            </span>
            <button className="icon-button" onClick={logout} title="Sign out" aria-label="Sign out">
              <IconSignOut />
            </button>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
