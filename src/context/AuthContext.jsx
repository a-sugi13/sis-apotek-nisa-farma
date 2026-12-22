import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { normalizeRole, setCustomPermissionsCache } from '../config/rbac';

const STORAGE_KEY = 'apotek_active_user';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...parsed, role: normalizeRole(parsed.role) };
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [rolePermissions, setRolePermissions] = useState({});
  const [organizations, setOrganizations] = useState([]);
  const [allowedOrgIds, setAllowedOrgIds] = useState([]);

  const refreshAllowedOrgs = async (userId = currentUser?.id) => {
    if (!userId) {
      setAllowedOrgIds([]);
      return;
    }
    try {
      const { data } = await api.get(`/users/${userId}/org-access`);
      setAllowedOrgIds(Array.isArray(data) ? data.map(Number) : []);
    } catch {
      setAllowedOrgIds([]);
    }
  };

  useEffect(() => {
    refreshAllowedOrgs(currentUser?.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  useEffect(() => {
    api
      .get('/role-permissions')
      .then(({ data }) => {
        setRolePermissions(data || {});
        setCustomPermissionsCache(data || {});
      })
      .catch(() => {});

    api
      .get('/organizations')
      .then(({ data }) => {
        setOrganizations(Array.isArray(data) ? data : []);
      })
      .catch(() => {});
  }, []);

  const persistUser = (user) => {
    const normalized = { ...user, role: normalizeRole(user.role) };
    setCurrentUser(normalized);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  };

  const login = async (username, password) => {
    const { data } = await api.post('/auth/login', { username, password });
    persistUser(data);
    return data;
  };

  const switchRole = (role) => {
    if (!currentUser) return;
    persistUser({
      ...currentUser,
      role: normalizeRole(role),
    });
  };

  const switchOrganization = async (orgId) => {
    if (!currentUser) return null;
    const found = orgId
      ? organizations.find((o) => String(o.id) === String(orgId))
      : null;

    await api.put(`/users/${currentUser.id}`, {
      username: currentUser.username,
      name: currentUser.name,
      email: currentUser.email,
      role: currentUser.role,
      org_id: found ? found.id : null,
      status: currentUser.status || 'Aktif',
    });

    logout();
    return found ? `${found.code} — ${found.name}` : 'PUSAT — Semua Cabang';
  };

  const saveRolePermissions = async (role, allowedPaths) => {
    await api.put(`/role-permissions/${role}`, { allowed_paths: allowedPaths });
    setRolePermissions((prev) => {
      const next = { ...prev, [role]: allowedPaths };
      setCustomPermissionsCache(next);
      return next;
    });
  };

  const logout = () => {
    localStorage.removeItem(STORAGE_KEY);
    setCurrentUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        rolePermissions,
        organizations,
        allowedOrgIds,
        refreshAllowedOrgs,
        login,
        switchRole,
        switchOrganization,
        saveRolePermissions,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
