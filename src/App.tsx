import { useState } from 'react';
import { Canvas } from './components/Canvas';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { CanvasToolbar } from './components/CanvasToolbar';
import { AddNodeButton } from './components/AddNodeButton';
import { IconChain } from './components/icons';
import { useSettingsStore } from './store/settingsStore';
import { useRoadmapStore } from './store/roadmapStore';
import './App.css';

function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const connectMode = useSettingsStore((s) => s.connectMode);
  const setConnectMode = useSettingsStore((s) => s.setConnectMode);
  const addNode = useRoadmapStore((s) => s.addNode);

  return (
    <div id="app-shell">
      <TitleBar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
      />
      <div className="app-body">
        <Sidebar panelOpen={sidebarOpen} />
        <div className="canvas-area">
          <Canvas />
          <CanvasToolbar />
          <div className="bottom-toolbar">
            <AddNodeButton onAdd={addNode} />
            <button
              type="button"
              className={
                connectMode
                  ? 'bottom-toolbar-button bottom-toolbar-button-active'
                  : 'bottom-toolbar-button'
              }
              title="연결 모드"
              onClick={() => setConnectMode(!connectMode)}
            >
              <IconChain />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
