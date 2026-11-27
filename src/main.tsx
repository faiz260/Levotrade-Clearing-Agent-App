import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import ReactDOM from 'react-dom';
import './app.css';

// The design-system bundle reads window.React when it runs, so expose this app's React first.
const w = window as unknown as Record<string, unknown>;
w.React = React;
w.ReactDOM = { ...ReactDOM, ...ReactDOMClient };

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

loadScript('/ds/bundle.js').then(async () => {
  const { default: App } = await import('./App');
  ReactDOMClient.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
