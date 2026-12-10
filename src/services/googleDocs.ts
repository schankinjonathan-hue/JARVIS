import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface GoogleWorkspaceDocumentData {
  type: 'doc' | 'slides';
  id: string;
  title: string;
  content: string;
  url: string;
  pageCount: number;
}

export function parseGoogleWorkspaceDocUrl(
  rawInput: string
): { type: 'doc' | 'slides'; id: string } | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  const docMatch = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  if (docMatch?.[1]) {
    return { type: 'doc', id: docMatch[1] };
  }

  const slidesMatch = trimmed.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/i);
  if (slidesMatch?.[1]) {
    return { type: 'slides', id: slidesMatch[1] };
  }

  // Raw Google file ID fallback (assume Docs first)
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return { type: 'doc', id: trimmed };
  }

  return null;
}

function extractTextFromStructuralElements(elements: any[]): string {
  if (!Array.isArray(elements)) return '';
  const chunks: string[] = [];

  for (const el of elements) {
    if (el?.paragraph?.elements && Array.isArray(el.paragraph.elements)) {
      const line = el.paragraph.elements
        .map((pEl: any) => pEl?.textRun?.content || '')
        .join('');
      if (line.trim()) chunks.push(line.trim());
    } else if (el?.table?.tableRows && Array.isArray(el.table.tableRows)) {
      for (const row of el.table.tableRows) {
        const cellTexts = (row?.tableCells || [])
          .map((cell: any) => extractTextFromStructuralElements(cell?.content || []))
          .filter(Boolean);
        if (cellTexts.length > 0) chunks.push(cellTexts.join(' | '));
      }
    } else if (el?.tableOfContents?.content) {
      const toc = extractTextFromStructuralElements(el.tableOfContents.content);
      if (toc) chunks.push(toc);
    }
  }

  return chunks.join('\n');
}

function extractTextFromPageElements(pageElements: any[]): string {
  if (!Array.isArray(pageElements)) return '';
  const lines: string[] = [];

  for (const el of pageElements) {
    if (el?.shape?.text?.textElements && Array.isArray(el.shape.text.textElements)) {
      const text = el.shape.text.textElements
        .map((te: any) => te?.textRun?.content || '')
        .join('')
        .trim();
      if (text) lines.push(text);
    } else if (el?.table?.tableRows && Array.isArray(el.table.tableRows)) {
      for (const row of el.table.tableRows) {
        const rowCells = (row?.tableCells || [])
          .map((cell: any) =>
            (cell?.text?.textElements || [])
              .map((te: any) => te?.textRun?.content || '')
              .join('')
              .trim()
          )
          .filter(Boolean);
        if (rowCells.length > 0) lines.push(rowCells.join(' | '));
      }
    } else if (el?.elementGroup?.children) {
      const nested = extractTextFromPageElements(el.elementGroup.children);
      if (nested) lines.push(nested);
    }
  }

  return lines.join('\n');
}

export async function fetchGoogleDocOrSlidesContent(
  input: string
): Promise<GoogleWorkspaceDocumentData> {
  const parsed = parseGoogleWorkspaceDocUrl(input);
  if (!parsed) {
    throw new Error(
      'Bitte fügen Sie eine gültige Google-Docs- oder Google-Slides-URL (oder Dokument-ID) ein.'
    );
  }

  const token = await getAccessToken();
  if (!token) {
    throw new Error('Bitte melden Sie sich zuerst mit Ihrem Google-Konto an.');
  }

  const fetchDoc = async (docId: string): Promise<GoogleWorkspaceDocumentData> => {
    const res = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) {
      setAccessTokenInMemory(null);
      throw new Error('Google-Sitzung abgelaufen. Bitte erneut mit Google verbinden.');
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData?.error?.message || `Google Docs konnte nicht geladen werden (Status ${res.status}).`
      );
    }
    const data = await res.json();
    const content = extractTextFromStructuralElements(data?.body?.content || []);
    return {
      type: 'doc',
      id: docId,
      title: data?.title || 'Google Dokument',
      content: content.slice(0, 14000),
      url: `https://docs.google.com/document/d/${docId}/edit`,
      pageCount: Math.max(1, Math.ceil(content.length / 1800)),
    };
  };

  const fetchSlides = async (presId: string): Promise<GoogleWorkspaceDocumentData> => {
    const res = await fetch(
      `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) {
      setAccessTokenInMemory(null);
      throw new Error('Google-Sitzung abgelaufen. Bitte erneut mit Google verbinden.');
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData?.error?.message || `Google Slides konnte nicht geladen werden (Status ${res.status}).`
      );
    }
    const data = await res.json();
    const slides = Array.isArray(data?.slides) ? data.slides : [];
    const slideBlocks = slides.map((slide: any, idx: number) => {
      const body = extractTextFromPageElements(slide?.pageElements || []);
      return body ? `Folie ${idx + 1}:\n${body}` : '';
    });
    const content = slideBlocks.filter(Boolean).join('\n\n');
    return {
      type: 'slides',
      id: presId,
      title: data?.title || 'Google Präsentation',
      content: content.slice(0, 14000),
      url: `https://docs.google.com/presentation/d/${presId}/edit`,
      pageCount: slides.length || 1,
    };
  };

  if (parsed.type === 'slides') {
    return await fetchSlides(parsed.id);
  }
  return await fetchDoc(parsed.id);
}
