import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Layout } from './components/Layout';
import { DataProvider } from './data/DataProvider';
import './index.css';
import { AreaPage } from './pages/AreaPage';
import { ExcursionPage } from './pages/ExcursionPage';
import { HikesPage } from './pages/HikesPage';
import { Home } from './pages/Home';
import { LogPage } from './pages/LogPage';
import { NotFound } from './pages/NotFound';
import { PlacePage } from './pages/PlacePage';
import { RankingPage } from './pages/RankingPage';

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/places/:slug', element: <PlacePage /> },
      { path: '/hikes', element: <HikesPage /> },
      { path: '/hikes/:slug', element: <ExcursionPage /> },
      { path: '/excursions/:slug', element: <ExcursionPage /> },
      { path: '/areas/:slug', element: <AreaPage /> },
      { path: '/log', element: <LogPage /> },
      { path: '/ranking', element: <RankingPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DataProvider>
      <RouterProvider router={router} />
    </DataProvider>
  </StrictMode>,
);
