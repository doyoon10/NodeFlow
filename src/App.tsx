import { useRef, useState } from 'react';
import { Canvas } from './components/Canvas';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { CanvasToolbar } from './components/CanvasToolbar';
import { AddNodeButton } from './components/AddNodeButton';
import { IconChain } from './components/icons';
import { useSettingsStore } from './store/settingsStore';
import { useRoadmapStore } from './store/roadmapStore';
import { useViewportStore } from './store/viewportStore';
import type { SizeLevel } from './types/roadmap';
import './App.css';

function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const connectMode = useSettingsStore((s) => s.connectMode);
  const setConnectMode = useSettingsStore((s) => s.setConnectMode);
  const addNode = useRoadmapStore((s) => s.addNode);
  const activePageId = useRoadmapStore((s) => s.activePageId);
  const canvasAreaRef = useRef<HTMLDivElement>(null);

  // 새 노드는 트리 구조상 위치가 아니라 "지금 보고 있는 화면 중앙"에 생기게 한다 —
  // .canvas-area는 Canvas의 svg를 꽉 채우는 컨테이너라 같은 사각형을 그대로 쓸 수 있다.
  function handleAddNode(sizeLevel: SizeLevel) {
    const rect = canvasAreaRef.current?.getBoundingClientRect();
    if (!rect) {
      addNode(sizeLevel);
      return;
    }
    const { zoom, panX, panY } = useViewportStore.getState();
    addNode(sizeLevel, {
      x: (rect.width / 2 - panX) / zoom,
      y: (rect.height / 2 - panY) / zoom,
    });
  }

  return (
    <div id="app-shell">
      <TitleBar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
      />
      <div className="app-body">
        {sidebarOpen && <Sidebar />}
        <div className="canvas-area" ref={canvasAreaRef}>
          {/* 페이지가 바뀌면 Canvas를 새로 만들어서, 선택/편집 중이던 노드나 재생 중이던
              애니메이션 같은 이전 페이지의 화면 상태가 새 페이지로 딸려오지 않게 한다. */}
          <Canvas key={activePageId} />
          <CanvasToolbar />
          <div className="bottom-toolbar">
            <AddNodeButton onAdd={handleAddNode} />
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
