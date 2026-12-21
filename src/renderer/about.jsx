import React from 'react';
import { createRoot } from 'react-dom/client';
import AboutApp from '@/renderer/components/about/AboutApp';
import './lib/i18n';
import './styles/globals.css';

createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <AboutApp />
    </React.StrictMode>
);
