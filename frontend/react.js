import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';

// Only this small status component uses React.
// All other page elements are written in index.html.
const container = document.getElementById('react-status');

function SummaryStatus() {
    const [message, setMessage] = useState(
        container.dataset.message || 'Waiting for audio'
    );

    useEffect(() => {
        function updateStatus(event) {
            setMessage(event.detail);
        }
        window.addEventListener('summary-status', updateStatus);
        setMessage(container.dataset.message || 'Waiting for audio');
        return () => window.removeEventListener('summary-status', updateStatus);
    }, []);

    return React.createElement('span', null, 'Summary status: ' + message);
}

createRoot(container).render(React.createElement(SummaryStatus));
