import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// gcp-css: the look of buttons, links, checkboxes, text and tooltips (see the comment at the top of the file)
import './gcp-css.css';
// tooltips (popover-react-tooltip skill): placement, interestfor polyfill, popoverTarget on any element
import './components/popover/popover.css';
import 'interestfor';
import './components/popover/popover.js';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
