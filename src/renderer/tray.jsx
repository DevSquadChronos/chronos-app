import React from 'react';
import { createRoot } from 'react-dom/client';
import TrayApp from '@/renderer/components/tray/TrayApp';
import './lib/i18n';
import './styles/globals.css';

createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <TrayApp />
    </React.StrictMode>
);
