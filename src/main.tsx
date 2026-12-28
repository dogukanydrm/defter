import React from 'react';
import ReactDOM from 'react-dom/client';
const App=React.lazy(()=>import('./App'));

import './style.css';
import './theme.css';
import './appearance';

const app=<React.Suspense fallback={<main className="access-gate" role="status">Notların açılıyor…</main>}><App/></React.Suspense>;
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{app}</React.StrictMode>);
