import { useState } from 'react';
import { IconPanelLeft, IconChevronLeft, IconChevronRight, IconGraph, IconX, IconLogo, IconPlus } from './icons';
import { InlineRenameInput } from './InlineRenameInput';
import { SIDEBAR_WIDTH, SIDEBAR_RAIL_WIDTH } from '../constants';
import { useRoadmapStore } from '../store/roadmapStore';

interface TitleBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export function TitleBar({ sidebarOpen, onToggleSidebar }: TitleBarProps) {
  const pages = useRoadmapStore((s) => s.pages);
  const openPageIds = useRoadmapStore((s) => s.openPageIds);
  const activePageId = useRoadmapStore((s) => s.activePageId);
  const addPage = useRoadmapStore((s) => s.addPage);
  const openPage = useRoadmapStore((s) => s.openPage);
  const closeTab = useRoadmapStore((s) => s.closeTab);
  const renamePage = useRoadmapStore((s) => s.renamePage);
  /** 더블클릭해서 이름을 고치는 중인 탭. */
  const [editingId, setEditingId] = useState<string | null>(null);

  const openPages = openPageIds.flatMap((id) => pages.find((page) => page.id === id) ?? []);

  return (
    <header className="app-titlebar">
      <div className="app-titlebar-brand" style={{ width: sidebarOpen ? SIDEBAR_WIDTH : SIDEBAR_RAIL_WIDTH }}>
        <div className="brand-logo-slot" style={{ width: SIDEBAR_RAIL_WIDTH }}>
          <IconLogo size={30} className="brand-logo" />
        </div>
      </div>
      <div className="app-titlebar-main">
        <button type="button" className="icon-button" onClick={onToggleSidebar} title="사이드바 토글">
          <IconPanelLeft />
        </button>
        <button type="button" className="icon-button" title="뒤로" disabled>
          <IconChevronLeft />
        </button>
        <button type="button" className="icon-button" title="앞으로" disabled>
          <IconChevronRight />
        </button>
        <div className="tab-strip">
          {openPages.map((page) => (
            <div
              key={page.id}
              className={page.id === activePageId ? 'tab tab-active' : 'tab'}
              title={page.title}
              onClick={() => openPage(page.id)}
              onDoubleClick={() => setEditingId(page.id)}
            >
              <IconGraph size={13} />
              {editingId === page.id ? (
                <InlineRenameInput
                  className="tab-title-input"
                  initialValue={page.title}
                  onCommit={(value) => {
                    renamePage(page.id, value);
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <span className="tab-title">{page.title}</span>
              )}
              {openPages.length > 1 && (
                <button
                  type="button"
                  className="tab-close"
                  title="탭 닫기"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(page.id);
                  }}
                >
                  <IconX size={8} />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="icon-button tab-add" title="새 페이지" onClick={() => addPage()}>
            <IconPlus size={12} />
          </button>
        </div>
      </div>
    </header>
  );
}
