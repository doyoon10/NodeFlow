import { Fragment, useMemo, useState } from 'react';
import { IconCollapseAll, IconExpandAll, IconTreeDisclosure, IconGraph, IconPlus, IconX } from './icons';
import { InlineRenameInput } from './InlineRenameInput';
import { SIDEBAR_WIDTH } from '../constants';
import { useRoadmapStore, type RoadmapPage } from '../store/roadmapStore';

/** 노션처럼 페이지를 트리로 나열하는 사이드바 — 페이지 안에 하위 페이지를 계속 만들 수 있다. */
/** 하위 페이지가 한 단계 깊어질 때마다 들여쓰는 폭(px). */
const INDENT_STEP = 18;

export function Sidebar() {
  const pages = useRoadmapStore((s) => s.pages);
  const activePageId = useRoadmapStore((s) => s.activePageId);
  const addPage = useRoadmapStore((s) => s.addPage);
  const openPage = useRoadmapStore((s) => s.openPage);
  const renamePage = useRoadmapStore((s) => s.renamePage);
  const deletePage = useRoadmapStore((s) => s.deletePage);
  /** 하위 페이지를 접어둔 페이지 id — 기본은 전부 펼친 상태. */
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  /** 더블클릭해서 이름을 고치는 중인 페이지. */
  const [editingId, setEditingId] = useState<string | null>(null);

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, RoadmapPage[]>();
    for (const page of pages) {
      const siblings = map.get(page.parentId);
      if (siblings) siblings.push(page);
      else map.set(page.parentId, [page]);
    }
    return map;
  }, [pages]);

  const parentIds = pages.filter((page) => childrenByParent.has(page.id)).map((page) => page.id);
  const allCollapsed = parentIds.every((id) => collapsedIds.has(id));

  function setCollapsed(id: string, collapsed: boolean) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (collapsed) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function handleAddChild(parentId: string) {
    // 접어둔 페이지에 추가하면 새 페이지가 안 보이므로 먼저 펼친다.
    setCollapsed(parentId, false);
    addPage(parentId);
  }

  // 삭제는 되돌릴 수 없으므로, 하위 페이지나 노드가 딸려서 같이 사라질 때는 한 번 물어본다.
  function handleDelete(page: RoadmapPage) {
    const state = useRoadmapStore.getState();
    let subPageCount = -1;
    let nodeCount = 0;
    const pending = [page.id];
    while (pending.length > 0) {
      const id = pending.pop()!;
      subPageCount += 1;
      const nodes = id === state.activePageId ? state.nodes : state.inactivePages[id]?.nodes;
      if (nodes) nodeCount += Object.keys(nodes).length;
      for (const child of childrenByParent.get(id) ?? []) pending.push(child.id);
    }
    const extras = [
      subPageCount > 0 ? `하위 페이지 ${subPageCount}개` : null,
      nodeCount > 0 ? `노드 ${nodeCount}개` : null,
    ].filter((part) => part !== null);
    if (
      extras.length > 0 &&
      !window.confirm(
        `"${page.title}" 페이지를 삭제하면 ${extras.join('와 ')}도 함께 사라지고 되돌릴 수 없습니다. 삭제할까요?`,
      )
    )
      return;
    deletePage(page.id);
  }

  function renderRows(parentId: string | null, depth: number) {
    return (childrenByParent.get(parentId) ?? []).map((page) => {
      const hasChildren = childrenByParent.has(page.id);
      const isOpen = hasChildren && !collapsedIds.has(page.id);
      return (
        <Fragment key={page.id}>
          <div
            className={`tree-row${page.id === activePageId ? ' tree-row-active' : ''}`}
            style={{ paddingLeft: 10 + depth * INDENT_STEP }}
            title={page.title}
            onClick={() => openPage(page.id)}
            onDoubleClick={() => setEditingId(page.id)}
          >
            <span
              className="tree-chevron"
              onClick={(e) => {
                if (!hasChildren) return;
                e.stopPropagation();
                setCollapsed(page.id, isOpen);
              }}
              // 접기/펴기를 빠르게 두 번 눌러도 이름 편집으로 넘어가지 않게 한다.
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {hasChildren && <IconTreeDisclosure isOpen={isOpen} />}
            </span>
            <IconGraph size={15} className="tree-item-icon" />
            {editingId === page.id ? (
              <InlineRenameInput
                className="tree-label-input"
                initialValue={page.title}
                onCommit={(value) => {
                  renamePage(page.id, value);
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <span className="tree-label">{page.title}</span>
            )}
            <span className="page-row-actions" onDoubleClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="page-row-action"
                title="하위 페이지 추가"
                onClick={(e) => {
                  e.stopPropagation();
                  handleAddChild(page.id);
                }}
              >
                <IconPlus size={12} />
              </button>
              <button
                type="button"
                className="page-row-action"
                title="페이지 삭제"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(page);
                }}
              >
                <IconX size={9} />
              </button>
            </span>
          </div>
          {isOpen && (
            <div className="tree-children" style={{ ['--guide-left' as string]: `${28 + depth * INDENT_STEP}px` }}>
              {renderRows(page.id, depth + 1)}
            </div>
          )}
        </Fragment>
      );
    });
  }

  return (
    <aside className="sidebar" style={{ width: SIDEBAR_WIDTH }}>
      <div className="sidebar-toolbar">
        <span className="sidebar-title">페이지</span>
        <div className="sidebar-toolbar-spacer" />
        {parentIds.length > 0 && (
          <button
            type="button"
            className="icon-button"
            onClick={() => setCollapsedIds(allCollapsed ? new Set() : new Set(parentIds))}
            title={allCollapsed ? '모두 펴기' : '모두 접기'}
          >
            {allCollapsed ? <IconExpandAll /> : <IconCollapseAll />}
          </button>
        )}
      </div>

      <div className="sidebar-tree">
        {renderRows(null, 0)}
        <button type="button" className="tree-row page-add-row" onClick={() => addPage()}>
          <span className="tree-chevron">
            <IconPlus size={12} />
          </span>
          <span className="tree-label">새 페이지</span>
        </button>
      </div>
    </aside>
  );
}
