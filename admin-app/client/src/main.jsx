import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider, useLocation, useRouteError } from 'react-router';
import './styles.css';
import './lib/pwa';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import { AuthProvider, useAuth } from './context/auth';
import { ToastProvider } from './context/toast';
import Account from './pages/Account';
import Activity from './pages/Activity';
import Analytics from './pages/Analytics';
import CollectionList from './pages/CollectionList';
import Dashboard from './pages/Dashboard';
import Editor from './pages/Editor';
import Login from './pages/Login';
import Media from './pages/Media';
import Messages from './pages/Messages';
import NotFound from './pages/NotFound';
import Team from './pages/Team';

function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <p className="font-display text-xl font-bold">Something went wrong on this page</p>
        <p className="mt-2 text-sm text-ink-3">Reloading usually fixes it. Your saved content is safe.</p>
        <div className="mt-6 flex justify-center gap-2"><button className="btn btn-primary" onClick={() => location.reload()}>Reload</button><a className="btn btn-ghost" href="/">Dashboard</a></div>
      </div>
    </div>
  );
}

function RequireAuth({ children, owner = false }) {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) return <div className="mx-auto max-w-5xl p-10"><Loading /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (owner && user.role !== 'owner') return <Navigate to="/" replace />;
  return children;
}

const router = createBrowserRouter([
  { path: '/login', element: <Login />, errorElement: <RouteError /> },
  {
    path: '/',
    element: <RequireAuth><Layout /></RequireAuth>,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'edit/:collection/:file', element: <Editor /> },
      { path: 'c/:collection', element: <CollectionList /> },
      { path: 'c/:collection/:id', element: <Editor /> },
      { path: 'messages', element: <Messages /> },
      { path: 'messages/:id', element: <Messages /> },
      { path: 'media', element: <Media /> },
      { path: 'analytics', element: <RequireAuth owner><Analytics /></RequireAuth> },
      { path: 'team', element: <RequireAuth owner><Team /></RequireAuth> },
      { path: 'activity', element: <RequireAuth owner><Activity /></RequireAuth> },
      { path: 'account', element: <Account /> },
      { path: '*', element: <NotFound /> }
    ]
  }
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ToastProvider>
  </StrictMode>
);
