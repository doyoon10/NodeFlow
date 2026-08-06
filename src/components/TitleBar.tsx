import { IconPanelLeft, IconChevronLeft, IconChevronRight, IconGraph, IconX, IconLogo } from './icons';
import { SIDEBAR_WIDTH, SIDEBAR_RAIL_WIDTH } from '../constants';

interface TitleBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export function TitleBar({ sidebarOpen, onToggleSidebar }: TitleBarProps) {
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
          <div className="tab tab-active">
            <IconGraph size={13} />
            <span>개발 로드맵</span>
            <button type="button" className="tab-close" title="탭 닫기">
              <IconX size={8} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
