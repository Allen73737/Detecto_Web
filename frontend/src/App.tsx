import { Route, Routes } from 'react-router-dom';
import { Shell } from '@/components/layout/Shell';
import { About } from '@/routes/About';
import { Home } from '@/routes/Home';
import { NotFound } from '@/routes/NotFound';
import { History, Report, Scan } from '@/routes/placeholders';
import { Privacy } from '@/routes/Privacy';

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="scan/:id" element={<Scan />} />
        <Route path="report/:id" element={<Report />} />
        <Route path="history" element={<History />} />
        <Route path="about" element={<About />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
