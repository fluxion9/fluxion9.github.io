// Who is signed in, the content schema, and the navigation built from it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post, setUnauthorizedHandler } from '../lib/api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Sidebar entries for the content in schema.yml: every fixed page and every list.
export function contentNav(schema, isOwner) {
  const items = [];
  for (const collection of schema?.collections || []) {
    if (collection.ownerOnly && !isOwner) continue;
    if (collection.type === 'folder') {
      items.push({ to: `/c/${collection.name}`, label: collection.label, icon: collection.icon, group: collection.group, description: collection.description, collection: collection.name });
    } else {
      for (const file of collection.files) {
        items.push({ to: `/edit/${collection.name}/${file.name}`, label: file.label, icon: file.icon, group: file.group, description: file.description, collection: collection.name });
      }
    }
  }
  return items;
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, schema: null });
  const load = useCallback(async () => {
    try {
      const [user, schema] = await Promise.all([get('/api/me'), get('/api/schema')]);
      setState({ loading: false, user, schema });
    } catch {
      setState({ loading: false, user: null, schema: null });
    }
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(() => setState(s => (s.user ? { ...s, user: null } : s)));
    load();
  }, [load]);
  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => {});
    setState({ loading: false, user: null, schema: null });
  }, []);
  const value = useMemo(() => ({
    ...state,
    isOwner: state.user?.role === 'owner',
    reload: load,
    logout,
    nav: contentNav(state.schema, state.user?.role === 'owner'),
    collection: name => state.schema?.collections.find(c => c.name === name)
  }), [state, load, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
