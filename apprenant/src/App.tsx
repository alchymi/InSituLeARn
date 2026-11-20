import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Home from './routes/Home';
import { Spinner } from './ui';

// The experience page pulls in Three.js + MindAR + html2canvas (~3 MB). Keep it out
// of the initial bundle so the landing page loads instantly.
const ExperiencePage = lazy(() => import('./routes/ExperiencePage'));
const SpotRedirect = lazy(() => import('./routes/Redirects').then((m) => ({ default: m.SpotRedirect })));
const CardPage = lazy(() => import('./routes/CardPage'));
const QuestRedirect = lazy(() => import('./routes/Redirects').then((m) => ({ default: m.QuestRedirect })));

function RouteFallback() {
  return (
    <div className="h-full w-full flex items-center justify-center text-zinc-400">
      <Spinner className="w-8 h-8" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/e/:slug" element={<ExperiencePage />} />
          <Route path="/s/:spotId" element={<SpotRedirect />} />
          <Route path="/q/:questId" element={<QuestRedirect />} />
          <Route path="/carte" element={<CardPage />} />
          <Route path="/" element={<Home />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
