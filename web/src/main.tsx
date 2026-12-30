import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme';
import './styles/kit.css';
import './styles/empty.css';
import './styles/motion.css';
import './styles/web.css';
import { queries } from './api/client';
import { App } from './App';
import { startMoving } from './kit/move';
import { Talk } from './kit/talk';

const app = document.getElementById('movo')!;
startMoving(app);
createRoot(app).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <Talk><App /></Talk>
    </QueryClientProvider>
  </StrictMode>,
);
