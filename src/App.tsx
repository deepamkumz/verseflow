import React, { useEffect, useState } from 'react';
import { EdgeGlowApp } from './components/EdgeGlowApp';
import { FullScreenApp } from './components/FullScreenApp';
import { OverlayApp } from './components/OverlayApp';
import { PlayerWidgetApp } from './components/PlayerWidgetApp';
import { WindowApp } from './components/WindowApp';

export const App: React.FC = () => {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (hash.startsWith('#/overlay')) {
    return <OverlayApp />;
  }

  if (hash.startsWith('#/edge')) {
    return <EdgeGlowApp />;
  }

  if (hash.startsWith('#/widget')) {
    return <PlayerWidgetApp />;
  }

  if (hash.startsWith('#/fullscreen')) {
    return <FullScreenApp />;
  }

  return <WindowApp />;
};
