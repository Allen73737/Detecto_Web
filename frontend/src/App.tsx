import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from '@/components/layout/Shell';
import { About } from '@/routes/About';
import { Faq } from '@/routes/Faq';
import { History } from '@/routes/History';
import { Home } from '@/routes/Home';
import { NotFound } from '@/routes/NotFound';
import { Privacy } from '@/routes/Privacy';
import { Share } from '@/routes/Share';
import { Terms } from '@/routes/Terms';

// Heavy routes load on demand so the scanner-first home page ships a small bundle.
const Admin = lazy(() => import('@/routes/Admin').then((m) => ({ default: m.Admin })));
const CaseDetail = lazy(() =>
  import('@/routes/CaseDetail').then((m) => ({ default: m.CaseDetail })),
);
const Cases = lazy(() => import('@/routes/Cases').then((m) => ({ default: m.Cases })));
const Developers = lazy(() =>
  import('@/routes/Developers').then((m) => ({ default: m.Developers })),
);
const Intelligence = lazy(() =>
  import('@/routes/Intelligence').then((m) => ({ default: m.Intelligence })),
);
const Report = lazy(() => import('@/routes/Report').then((m) => ({ default: m.Report })));
const Scan = lazy(() => import('@/routes/Scan').then((m) => ({ default: m.Scan })));
const SafetyHub = lazy(() => import('@/routes/Safety').then((m) => ({ default: m.SafetyHub })));
const SafetyCenter = lazy(() =>
  import('@/routes/Safety').then((m) => ({ default: m.SafetyCenter })),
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
        <Route path="share" element={<Share />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
