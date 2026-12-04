import '@fontsource-variable/geist';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/archivo/wdth.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { preloadWhenIdle } from './lib/preload';
import './styles/index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    // Data stays fresh for 30 s: revisiting a page shows it instantly instead of refetching.
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

preloadWhenIdle();

// Installable app + "Share to Detecto" (production only, so dev reloads are never stale).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* the site works without it */
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
);
