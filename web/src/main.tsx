import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme';
import './styles/kit.css';
import './styles/faces.css';
import './styles/empty.css';
import './styles/motion.css';
import './styles/web.css';
import { queries } from './api/client';
import { App } from './App';
import { startMoving } from './kit/move';
import { keepDrawings } from './kit/regulars';
import { Talk } from './kit/talk';

const app = document.getElementById('movo')!;
startMoving(app);
keepDrawings();
createRoot(app).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <Talk><App /></Talk>
    </QueryClientProvider>
  </StrictMode>,
);
