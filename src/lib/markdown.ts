// 노드 문서 사이드바 미리보기용 — 아주 가벼운 마크다운 → HTML 변환기.
// 외부 라이브러리 없이 제목(#, ##, ###) / 굵게(**) / 기울임(*) / 목록(-) / 문단만 지원한다.

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// HTML 이스케이프가 끝난 텍스트에만 적용 — 굵게를 먼저 치환해서 남는 낱개 *만 기울임으로 처리.
function renderInline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

export function renderMarkdown(source: string): string {
  const lines = escapeHtml(source).split('\n');
  const htmlParts: string[] = [];
  let listItems: string[] | null = null;
  let paragraphLines: string[] = [];

  function flushParagraph() {
    if (paragraphLines.length === 0) return;
    htmlParts.push(`<p>${renderInline(paragraphLines.join('<br/>'))}</p>`);
    paragraphLines = [];
  }

  function flushList() {
    if (!listItems) return;
    htmlParts.push(
      `<ul>${listItems.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`,
    );
    listItems = null;
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    const listMatch = line.match(/^[-*]\s+(.*)$/);

    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      htmlParts.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (listMatch) {
      flushParagraph();
      if (!listItems) listItems = [];
      listItems.push(listMatch[1]);
      continue;
    }

    if (line.trim() === '') {
      flushParagraph();
      flushList();
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }
  flushParagraph();
  flushList();

  return htmlParts.join('\n');
}
