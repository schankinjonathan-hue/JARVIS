export interface BlueprintStep {
  step: number;
  title: string;
  detail: string;
}

export interface GeneratedBlueprint {
  id: string;
  title: string;
  category: string;
  summary: string;
  scale: string;
  dimensions: string;
  materials: string[];
  tools: string[];
  steps: BlueprintStep[];
  safetyNotes: string[];
  svg: string;
  pngDataUrl?: string;
  createdAt: string;
}

const BLUEPRINT_STORAGE_KEY = 'jarvis_generated_blueprints_v1';

/**
 * Renders a technical SVG string into a crisp high-resolution PNG data URL (default 2400x1500)
 * using an offscreen HTMLCanvasElement so blueprints behave as real downloadable/zoomable images.
 */
export async function renderBlueprintSvgToPngDataUrl(
  svgMarkup: string,
  width = 2400,
  height = 1500
): Promise<string | undefined> {
  if (typeof window === 'undefined' || !svgMarkup.trim()) return undefined;

  const normalizedSvg = svgMarkup.includes('xmlns=')
    ? svgMarkup
    : svgMarkup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');

  const blob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG rasterization failed'));
      image.src = blobUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#06142c';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function buildBlueprintSvgDataUrl(svgMarkup: string): string {
  const normalizedSvg = svgMarkup.includes('xmlns=')
    ? svgMarkup
    : svgMarkup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalizedSvg)}`;
}

export function loadSavedBlueprints(): GeneratedBlueprint[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BLUEPRINT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((b) => b && typeof b.id === 'string' && typeof b.svg === 'string');
  } catch {
    return [];
  }
}

export function saveBlueprintsToStorage(list: GeneratedBlueprint[]): void {
  if (typeof window === 'undefined') return;
  // Store SVG + structured guide (omit redundant large PNG data URLs to stay well within localStorage quota)
  const compact = list.slice(-16).map((item) => ({
    ...item,
    pngDataUrl: undefined,
  }));
  try {
    window.localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    try {
      window.localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(compact.slice(-6)));
    } catch {
      // Ignore quota exceeded
    }
  }
}
