import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const root = document.getElementById('root') as HTMLElement;
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// hydrate the prerendered markup instead of rebuilding it, or the rebuilt hero counts as a late LCP; the dev server
// serves an empty root, which only a fresh render can fill
if (root.hasChildNodes()) ReactDOM.hydrateRoot(root, app);
else ReactDOM.createRoot(root).render(app);
