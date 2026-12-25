import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './console.css';
import './lib/api.js';
import Member from './member/Member.jsx';

createRoot(document.getElementById('root')).render(
  <HashRouter>
    <Member />
  </HashRouter>,
);
