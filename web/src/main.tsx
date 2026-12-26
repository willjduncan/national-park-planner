import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Layout } from './components/Layout';
import { DataProvider } from './data/DataProvider';
import './index.css';
import { HikePage } from './pages/HikePage';
import { HikesPage } from './pages/HikesPage';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { PlacePage } from './pages/PlacePage';

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/places/:slug', element: <PlacePage /> },
      { path: '/hikes', element: <HikesPage /> },
      { path: '/hikes/:slug', element: <HikePage /> },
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
