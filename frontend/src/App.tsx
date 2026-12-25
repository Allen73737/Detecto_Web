import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from '@/components/layout/Shell';
import { load } from '@/lib/preload';
import { About } from '@/routes/About';
import { Faq } from '@/routes/Faq';
import { History } from '@/routes/History';
import { Home } from '@/routes/Home';
import { NotFound } from '@/routes/NotFound';
import { Privacy } from '@/routes/Privacy';
import { Share } from '@/routes/Share';
import { Terms } from '@/routes/Terms';

// Heavy routes load on demand so the scanner-first home page ships a small bundle.
const Admin = lazy(() =>
  load('/admin').then((m) => ({ default: (m as typeof import('@/routes/Admin')).Admin })),
);
const CaseDetail = lazy(() =>
  load('/case').then((m) => ({ default: (m as typeof import('@/routes/CaseDetail')).CaseDetail })),
);
const Cases = lazy(() =>
  load('/cases').then((m) => ({ default: (m as typeof import('@/routes/Cases')).Cases })),
);
const Developers = lazy(() =>
  load('/developers').then((m) => ({
    default: (m as typeof import('@/routes/Developers')).Developers,
  })),
);
const Intelligence = lazy(() =>
  load('/intelligence').then((m) => ({
    default: (m as typeof import('@/routes/Intelligence')).Intelligence,
  })),
);
const Report = lazy(() =>
  load('/report').then((m) => ({ default: (m as typeof import('@/routes/Report')).Report })),
);
const Scan = lazy(() =>
  load('/scan').then((m) => ({ default: (m as typeof import('@/routes/Scan')).Scan })),
);
const Study = lazy(() => import('@/routes/Study').then((m) => ({ default: m.Study })));
const SafetyHub = lazy(() =>
  load('/safety').then((m) => ({ default: (m as typeof import('@/routes/Safety')).SafetyHub })),
);
const SafetyCenter = lazy(() =>
  load('/safety').then((m) => ({ default: (m as typeof import('@/routes/Safety')).SafetyCenter })),
);

function page(el: ReactNode) {
  return (
    <Suspense
      fallback={
        <p role="status" className="py-24 text-center text-sm text-muted-foreground">
          Loading…
        </p>
      }
    >
      {el}
    </Suspense>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="scan/:id" element={page(<Scan />)} />
        <Route path="report/:id" element={page(<Report />)} />
        <Route path="history" element={<History />} />
        <Route path="cases" element={page(<Cases />)} />
        <Route path="cases/:id" element={page(<CaseDetail />)} />
        <Route path="safety" element={page(<SafetyHub />)} />
        <Route path="safety/:center" element={page(<SafetyCenter />)} />
        <Route path="intelligence" element={page(<Intelligence />)} />
        <Route path="developers" element={page(<Developers />)} />
        <Route path="admin" element={page(<Admin />)} />
        <Route path="about" element={<About />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="terms" element={<Terms />} />
        <Route path="faq" element={<Faq />} />
        <Route path="study" element={page(<Study />)} />
        <Route path="share" element={<Share />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
