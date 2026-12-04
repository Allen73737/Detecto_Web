import { Route, Routes } from 'react-router-dom';
import { Shell } from '@/components/layout/Shell';
import { About } from '@/routes/About';
import { Admin } from '@/routes/Admin';
import { CaseDetail } from '@/routes/CaseDetail';
import { Cases } from '@/routes/Cases';
import { Developers } from '@/routes/Developers';
import { Faq } from '@/routes/Faq';
import { History } from '@/routes/History';
import { Home } from '@/routes/Home';
import { Intelligence } from '@/routes/Intelligence';
import { NotFound } from '@/routes/NotFound';
import { Privacy } from '@/routes/Privacy';
import { Report } from '@/routes/Report';
import { SafetyCenter, SafetyHub } from '@/routes/Safety';
import { Scan } from '@/routes/Scan';
import { Terms } from '@/routes/Terms';

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="scan/:id" element={<Scan />} />
        <Route path="report/:id" element={<Report />} />
        <Route path="history" element={<History />} />
        <Route path="cases" element={<Cases />} />
        <Route path="cases/:id" element={<CaseDetail />} />
        <Route path="safety" element={<SafetyHub />} />
        <Route path="safety/:center" element={<SafetyCenter />} />
        <Route path="intelligence" element={<Intelligence />} />
        <Route path="developers" element={<Developers />} />
        <Route path="admin" element={<Admin />} />
        <Route path="about" element={<About />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="terms" element={<Terms />} />
        <Route path="faq" element={<Faq />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
