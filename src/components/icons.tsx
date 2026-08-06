import {
  graphIcon,
  closeIcon,
  treeChevron,
  folderPlusIcon,
  fileIcon,
  brainIcon,
  brainRailIcon,
  filePlusIcon,
  searchIcon,
  railDocIcon,
  railGraphIcon,
  settingsGear,
  plusIcon,
  addPlusIcon,
  refreshIcon,
  undoIcon,
  redoIcon,
  chainIcon,
} from '../assets/figma';

interface IconProps {
  size?: number;
  className?: string;
}

/** 세로/가로 비율이 다른 원본 에셋을 그대로 살려서 렌더링. */
function AssetIcon({
  src,
  w,
  h,
  size,
  className,
  rotate,
}: {
  src: string;
  w: number;
  h: number;
  size?: number;
  className?: string;
  rotate?: number;
}) {
  const scale = size ? size / Math.max(w, h) : 1;
  return (
    <img
      src={src}
      alt=""
      className={className}
      style={{
        width: w * scale,
        height: h * scale,
        transform: rotate ? `rotate(${rotate}deg)` : undefined,
        display: 'block',
      }}
    />
  );
}

export function IconSearch({ size = 13, className }: IconProps) {
  return (
    <AssetIcon
      src={searchIcon}
      w={12.25}
      h={12.54}
      size={size}
      className={className}
    />
  );
}

export function IconFilePlus({ size = 16, className }: IconProps) {
  return (
    <AssetIcon
      src={filePlusIcon}
      w={13.75}
      h={17.3}
      size={size}
      className={className}
    />
  );
}

export function IconFolderPlus({ size = 18, className }: IconProps) {
  return (
    <AssetIcon
      src={folderPlusIcon}
      w={18.42}
      h={14.64}
      size={size}
      className={className}
    />
  );
}

export function IconX({ size = 9.58, className }: IconProps) {
  return (
    <AssetIcon
      src={closeIcon}
      w={9.58}
      h={9.58}
      size={size}
      className={className}
    />
  );
}

/** 뒤로가기 (위쪽 셰브런 에셋을 왼쪽으로 회전). */
export function IconChevronLeft({ size = 10, className }: IconProps) {
  return (
    <AssetIcon
      src={treeChevron}
      w={9.52}
      h={5.34}
      size={size}
      rotate={-90}
      className={className}
    />
  );
}

/** 앞으로가기 (위쪽 셰브런 에셋을 오른쪽으로 회전). */
export function IconChevronRight({ size = 10, className }: IconProps) {
  return (
    <AssetIcon
      src={treeChevron}
      w={9.52}
      h={5.34}
      size={size}
      rotate={90}
      className={className}
    />
  );
}

/** 트리 접힘/펼침 표시. isOpen이면 아래를 향하고, 아니면 오른쪽을 향함. */
export function IconTreeDisclosure({
  size = 10,
  className,
  isOpen,
}: IconProps & { isOpen: boolean }) {
  return (
    <AssetIcon
      src={treeChevron}
      w={9.52}
      h={5.34}
      size={size}
      rotate={isOpen ? 180 : 90}
      className={className}
    />
  );
}

export function IconPanelLeft({ size = 17, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
      <rect
        x={3.33}
        y={4.42}
        width={17.33}
        height={15.17}
        rx={3}
        fill="none"
        stroke="rgba(255,255,255,0.5)"
        strokeWidth={1.083}
      />
      <rect
        x={5.56}
        y={7.4}
        width={1.84}
        height={8.67}
        rx={0.9}
        fill="rgba(255,255,255,0.5)"
      />
    </svg>
  );
}

export function IconFileText({ size = 15, className }: IconProps) {
  return (
    <AssetIcon
      src={fileIcon}
      w={11.46}
      h={14.42}
      size={size}
      className={className}
    />
  );
}

export function IconGraph({ size = 13, className }: IconProps) {
  return (
    <AssetIcon
      src={graphIcon}
      w={12.5}
      h={12.5}
      size={size}
      className={className}
    />
  );
}

export function IconBrain({ size = 14, className }: IconProps) {
  return (
    <AssetIcon
      src={brainIcon}
      w={14.33}
      h={14.33}
      size={size}
      className={className}
    />
  );
}

export function IconSettings({ size = 16, className }: IconProps) {
  return (
    <AssetIcon
      src={settingsGear}
      w={16}
      h={16}
      size={size}
      className={className}
    />
  );
}

export function IconPlus({ size = 14, className }: IconProps) {
  return (
    <AssetIcon src={plusIcon} w={14} h={14} size={size} className={className} />
  );
}

/** plus-icon과 같은 두께/굴림의 가로 막대만 남긴 마이너스. */
export function IconMinus({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" className={className}>
      <rect
        x={0}
        y={6}
        width={14}
        height={2}
        rx={1}
        fill="white"
        fillOpacity={0.5}
      />
    </svg>
  );
}

export function IconAddPlus({ size = 14, className }: IconProps) {
  return (
    <AssetIcon
      src={addPlusIcon}
      w={14}
      h={14}
      size={size}
      className={className}
    />
  );
}

export function IconChain({ size = 14.5, className }: IconProps) {
  return (
    <AssetIcon
      src={chainIcon}
      w={14.5}
      h={14.5}
      size={size}
      className={className}
    />
  );
}

export function IconRefresh({ size = 20, className }: IconProps) {
  return (
    <AssetIcon
      src={refreshIcon}
      w={20}
      h={21}
      size={size}
      className={className}
    />
  );
}

/** 루트 노드를 화면 중앙으로 이동시키는 버튼용 크로스헤어(조준) 아이콘. */
export function IconCenterTarget({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      className={className}
    >
      <circle cx="8" cy="8" r="2" fill="currentColor" />
      <path
        d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconUndo({ size = 19, className }: IconProps) {
  return (
    <AssetIcon src={undoIcon} w={19} h={19} size={size} className={className} />
  );
}

export function IconRedo({ size = 23, className }: IconProps) {
  return (
    <AssetIcon src={redoIcon} w={23} h={22} size={size} className={className} />
  );
}

/** 활동 막대(사이드바 왼쪽 레일) 아이콘: 문서/그래프/브레인 뷰 전환용. */
export function IconRailDoc({ size = 17, className }: IconProps) {
  return (
    <AssetIcon
      src={railDocIcon}
      w={13.75}
      h={17.3}
      size={size}
      className={className}
    />
  );
}

export function IconRailGraph({ size = 19, className }: IconProps) {
  return (
    <AssetIcon
      src={railGraphIcon}
      w={18.75}
      h={18.75}
      size={size}
      className={className}
    />
  );
}

export function IconRailBrain({ size = 17, className }: IconProps) {
  return (
    <AssetIcon
      src={brainRailIcon}
      w={17.2}
      h={17.2}
      size={size}
      className={className}
    />
  );
}

/** 두 셰브런이 모두 아래로 모임 - 트리를 접는(collapse-all) 동작. */
export function IconCollapseAll({ size = 14, className }: IconProps) {
  return (
    <span
      className={className}
      style={{ display: 'inline-flex', flexDirection: 'column', gap: 3 }}
    >
      <AssetIcon
        src={treeChevron}
        w={9.52}
        h={5.84}
        size={size * 0.7}
        rotate={0}
      />
      <AssetIcon
        src={treeChevron}
        w={9.52}
        h={5.84}
        size={size * 0.7}
        rotate={180}
      />
    </span>
  );
}

/** 셰브런이 위아래로 벌어짐 - 트리를 펼치는(expand-all) 동작. */
export function IconExpandAll({ size = 14, className }: IconProps) {
  return (
    <span
      className={className}
      style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}
    >
      <AssetIcon
        src={treeChevron}
        w={9.52}
        h={5.34}
        size={size * 0.7}
        rotate={180}
      />
      <AssetIcon
        src={treeChevron}
        w={9.52}
        h={5.34}
        size={size * 0.7}
        rotate={0}
      />
    </span>
  );
}

/** Ripple 브랜드 마크: 물방울 블롭. */
export function IconLogo({ size = 24, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size * (95 / 122)}
      viewBox="0 0 122 95"
      fill="none"
      className={className}
    >
      <path
        d="M38.7246 16.4561C32.1963 19.9548 32.1963 37.4477 25.668 43.046C19.1396 48.6442 10 52.843 10 59.8395C10 66.8361 19.1921 68.8441 24.3623 69.6358C33.5019 71.0353 37.4189 87.4789 50.4755 84.68C60.9208 82.4408 68.7548 73.8342 76.5888 71.0353C84.4228 68.2363 94.6297 78.0568 101.396 74.8837C106.619 72.4347 110.578 67.9975 111.842 61.239C113.845 50.5215 96.1737 48.9249 96.1737 38.8476C96.1737 36.0487 97.4794 34.299 97.4794 28.7014C97.4794 23.1038 92.2615 15.3216 86.6036 11.5898C81.381 9.14119 74.6884 9.64414 71.3661 12.2553C68.0439 14.8664 68.7548 15.0573 63.5322 15.0573C56.501 15.0573 45.2529 12.9575 38.7246 16.4561Z"
        fill="#24C4E6"
        stroke="#585858"
        strokeWidth="0.354532"
      />
    </svg>
  );
}
