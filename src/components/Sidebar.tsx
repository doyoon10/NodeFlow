import { useState } from 'react';
import {
  IconSearch,
  IconFilePlus,
  IconFolderPlus,
  IconCollapseAll,
  IconExpandAll,
  IconTreeDisclosure,
  IconFileText,
  IconGraph,
  IconBrain,
  IconSettings,
  IconRailDoc,
  IconRailGraph,
  IconRailBrain,
} from './icons';

type TreeItemType = 'folder' | 'file' | 'roadmap' | 'brainstorm';

interface TreeNode {
  id: string;
  label: string;
  type: TreeItemType;
  children?: TreeNode[];
}

const TREE: TreeNode[] = [
  {
    id: 'project',
    label: '프로젝트',
    type: 'folder',
    children: [
      { id: 'imt', label: 'IMT', type: 'file' },
      { id: 'toca', label: 'Toca', type: 'file' },
    ],
  },
  {
    id: 'roadmap-folder',
    label: '로드맵',
    type: 'folder',
    children: [
      { id: 'plan', label: '계획', type: 'folder', children: [] },
      { id: 'dev-roadmap', label: '개발 로드맵', type: 'roadmap' },
      { id: 'brainstorm-1', label: '브레인 스토밍', type: 'brainstorm' },
    ],
  },
  {
    id: 'idea',
    label: '아이디어',
    type: 'folder',
    children: [
      {
        id: 'archive',
        label: '보관함',
        type: 'folder',
        children: [{ id: 'brainstorm-2', label: '브레인 스토밍', type: 'brainstorm' }],
      },
      { id: 'imt-2', label: 'IMT', type: 'file' },
    ],
  },
];

const DEFAULT_EXPANDED = new Set(['project', 'roadmap-folder', 'idea', 'archive']);
/** 지금은 탭에 열려있는 로드맵 하나뿐이라 항상 이 항목만 활성 표시. */
const ACTIVE_ITEM_ID = 'dev-roadmap';

function collectFolderIds(nodes: TreeNode[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.type !== 'folder') continue;
    ids.push(node.id);
    if (node.children) ids.push(...collectFolderIds(node.children));
  }
  return ids;
}

const ALL_FOLDER_IDS = collectFolderIds(TREE);

function iconForType(type: TreeItemType) {
  switch (type) {
    case 'roadmap':
      return <IconGraph className="tree-item-icon" />;
    case 'brainstorm':
      return <IconBrain className="tree-item-icon" />;
    default:
      return <IconFileText className="tree-item-icon" />;
  }
}

function TreeItem({
  node,
  depth,
  expanded,
  onToggle,
}: {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (id: string) => void;
}) {
  const isFolder = node.type === 'folder';
  const isOpen = expanded.has(node.id);

  return (
    <>
      <div
        className={`tree-row${node.id === ACTIVE_ITEM_ID ? ' tree-row-active' : ''}`}
        style={{ paddingLeft: 10 + depth * 16 }}
        onClick={() => isFolder && onToggle(node.id)}
      >
        {isFolder ? (
          <span className="tree-chevron">
            <IconTreeDisclosure isOpen={isOpen} />
          </span>
        ) : (
          <span className="tree-chevron" />
        )}
        <span className="tree-label">{node.label}</span>
        {!isFolder && iconForType(node.type)}
      </div>
      {isFolder && isOpen && node.children && node.children.length > 0 && (
        <div
          className="tree-children"
          style={{ ['--guide-left' as string]: `${28 + depth * 16}px` }}
        >
          {node.children.map((child) => (
            <TreeItem key={child.id} node={child} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
          ))}
        </div>
      )}
    </>
  );
}

interface SidebarProps {
  panelOpen: boolean;
}

export function Sidebar({ panelOpen }: SidebarProps) {
  const [expanded, setExpanded] = useState(DEFAULT_EXPANDED);

  function handleToggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allExpanded = expanded.size >= ALL_FOLDER_IDS.length;

  function handleToggleAll() {
    setExpanded(allExpanded ? new Set() : new Set(ALL_FOLDER_IDS));
  }

  return (
    <aside className={`sidebar${panelOpen ? '' : ' sidebar-rail-only'}`}>
      <div className="sidebar-rail">
        <button type="button" className="icon-button" title="파일">
          <IconRailDoc size={17} />
        </button>
        <button type="button" className="icon-button" title="로드맵">
          <IconRailGraph size={19} />
        </button>
        <button type="button" className="icon-button" title="브레인 스토밍">
          <IconRailBrain size={17} />
        </button>
        <button type="button" className="icon-button sidebar-rail-settings" title="설정">
          <IconSettings size={16} />
        </button>
      </div>

      {panelOpen && (
        <div className="sidebar-panel">
          <div className="sidebar-toolbar">
            <button type="button" className="icon-button" title="검색">
              <IconSearch />
            </button>
            <div className="sidebar-toolbar-spacer" />
            <button type="button" className="icon-button" title="새 파일">
              <IconFilePlus />
            </button>
            <button type="button" className="icon-button" title="새 폴더">
              <IconFolderPlus />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={handleToggleAll}
              title={allExpanded ? '모두 접기' : '모두 펴기'}
            >
              {allExpanded ? <IconCollapseAll /> : <IconExpandAll />}
            </button>
          </div>

          <div className="sidebar-tree">
            {TREE.map((node) => (
              <TreeItem key={node.id} node={node} depth={0} expanded={expanded} onToggle={handleToggle} />
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
