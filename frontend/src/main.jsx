import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@astryxdesign/theme-neutral/fonts.css';
import './index.css';
import App from './App.jsx';
import { ThemeProvider } from './context/ThemeProvider.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
