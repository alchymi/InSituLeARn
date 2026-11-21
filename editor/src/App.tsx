import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from './stores/auth';
import { AppShell } from './ui/AppShell';
import { Spinner } from './ui';

// Route-level code splitting: Target pulls in Three.js + Quill, Experience pulls in
// the MindAR compiler on publish. Keep them out of the login/dashboard bundle.
const AuthPage = lazy(() => import('./routes/Auth'));
const Dashboard = lazy(() => import('./routes/Dashboard'));
const ExperiencePage = lazy(() => import('./routes/Experience'));
const TargetPage = lazy(() => import('./routes/Target'));
const PrintQrPage = lazy(() => import('./routes/PrintQr'));
const ResultsPage = lazy(() => import('./routes/Results'));
const AdminPage = lazy(() => import('./routes/Admin'));
const MediasPage = lazy(() => import('./routes/Medias'));
const SettingsPage = lazy(() => import('./routes/Settings'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RouteFallback() {
  return (
    <div className="flex items-center justify-center py-24 text-zinc-500">
      <Spinner className="w-6 h-6" />
    </div>
  );
}

function Protected({ children }: { children: JSX.Element }) {
  const user = useAuth((s) => s.user);
  const ready = useAuth((s) => s.ready);
  if (!ready) return null;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function PublicOnly({ children }: { children: JSX.Element }) {
  const user = useAuth((s) => s.user);
  const ready = useAuth((s) => s.ready);
  if (!ready) return null;
  if (user) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const hydrate = useAuth((s) => s.hydrate);
  useEffect(() => { hydrate(); }, [hydrate]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicOnly><Suspense fallback={<RouteFallback />}><AuthPage /></Suspense></PublicOnly>} />

          <Route element={<Protected><AppShell><Suspense fallback={<RouteFallback />}><Outlet /></Suspense></AppShell></Protected>}>
            <Route index element={<Dashboard />} />
            <Route path="quests/:id" element={<ExperiencePage />} />
            <Route path="quests/:id/targets/:targetId" element={<TargetPage />} />
            <Route path="quests/:id/results" element={<ResultsPage />} />
            <Route path="admin" element={<AdminPage />} />
            <Route path="medias" element={<MediasPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          {/* Printable sheet: authenticated, but without the app chrome */}
          <Route path="/quests/:id/print" element={<Protected><Suspense fallback={<RouteFallback />}><PrintQrPage /></Suspense></Protected>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
