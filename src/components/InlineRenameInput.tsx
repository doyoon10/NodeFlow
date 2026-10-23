import { useRef, useState } from 'react';

interface InlineRenameInputProps {
  className: string;
  initialValue: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}

/** 탭/사이드바의 페이지 이름을 그 자리에서 고치는 인풋 — Enter나 바깥 클릭으로 확정, Esc로 취소. */
export function InlineRenameInput({ className, initialValue, onCommit, onCancel }: InlineRenameInputProps) {
  const [value, setValue] = useState(initialValue);
  // Enter/Esc로 끝낸 뒤 인풋이 사라지면서 blur가 같이 불려도, 한 번 더 확정되지 않게 막는 표시.
  const finishedRef = useRef(false);

  function finish(commit: boolean) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (commit) onCommit(value);
    else onCancel();
  }

  return (
    <input
      autoFocus
      className={className}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onClick={(e) => e.stopPropagation()}
      // 인풋 안에서 단어를 고르려고 더블클릭한 게 바깥 행까지 올라가면 편집이 처음부터 다시 시작돼 버림.
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      }}
    />
  );
}
