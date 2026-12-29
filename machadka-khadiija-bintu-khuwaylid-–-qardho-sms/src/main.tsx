import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isPlatformHost } from './utils/siteBrand';

// index.html waa guud (Maamulka); cinwaanka machadka wuxuu leeyahay magaciisa iyo astaantiisa
if (!isPlatformHost()) {
  document.title = 'Machadka Khadiija Bintu Khuwaylid – Qardho SMS';
  document.querySelector('link[rel="icon"]')?.setAttribute('href', '/icons/icon-192.png');
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', '/icons/icon-180.png');
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', 'Machadka Khadiija');
}

createRoot(document.getElementById('root')!).render(<App />);

// PWA / Android app: service worker (bogga offline-ka)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
