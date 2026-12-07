import mermaid from 'mermaid';
import { saveBase64FileAs, saveFileAs, saveFileDialog } from './api';

export type DiagramTheme = 'dark' | 'light';

export interface RenderedMermaidResult {
  svg: string;
  width: number;
  height: number;
}

let renderCounter = 0;
let renderQueue: Promise<unknown> = Promise.resolve();

function extractSvgDimensions(svgString: string): { width: number; height: number } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (svg) {
      const vb = svg.getAttribute('viewBox');
      if (vb) {
        const parts = vb
          .trim()
          .split(/[\s,]+/)
          .map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          return { width: Math.ceil(parts[2]), height: Math.ceil(parts[3]) };
        }
      }
      const w = parseFloat(svg.getAttribute('width') || '');
      const h = parseFloat(svg.getAttribute('height') || '');
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        return { width: Math.ceil(w), height: Math.ceil(h) };
      }
    }
  } catch {
    // Fallback below
  }
  return { width: 800, height: 600 };
}

/**
 * Ensures the SVG has explicit xmlns and reasonable viewBox/dimensions for standalone export.
 */
function normalizeSvgForDisplay(svgString: string): { svg: string; width: number; height: number } {
  const { width, height } = extractSvgDimensions(svgString);
  let out = svgString;
  if (!out.includes('xmlns="http://www.w3.org/2000/svg"')) {
    out = out.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return { svg: out, width, height };
}

/**
 * Serializes Mermaid rendering calls because `mermaid.initialize` mutates global state.
 */
export function renderMermaidSvg(
  code: string,
  theme: DiagramTheme = 'dark',
  options?: { htmlLabels?: boolean }
): Promise<RenderedMermaidResult> {
  const trimmed = code.trim();
  if (!trimmed) {
    return Promise.resolve({ svg: '', width: 0, height: 0 });
  }

  const task = async (): Promise<RenderedMermaidResult> => {
    const id = `agy-mermaid-${Date.now()}-${++renderCounter}`;
    const htmlLabels = options?.htmlLabels ?? true;

    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      flowchart: { htmlLabels, useMaxWidth: false },
      sequence: { useMaxWidth: false },
      gantt: { useMaxWidth: false },
      suppressErrorRendering: true,
    });

    try {
      const { svg } = await mermaid.render(id, trimmed);
      return normalizeSvgForDisplay(svg);
    } finally {
      // Mermaid occasionally leaves temporary offscreen elements behind on errors
      const stray = document.getElementById(`d${id}`);
      if (stray) stray.remove();
      const strayDirect = document.getElementById(id);
      if (strayDirect && strayDirect.parentElement === document.body) {
        strayDirect.remove();
      }
    }
  };

  const next = renderQueue.then(task, task);
  renderQueue = next.catch(() => {});
  return next;
}

/**
 * Converts an SVG markup string to a PNG base64 string (without data URL prefix).
 */
export async function svgStringToPngBase64(
  svgString: string,
  backgroundColor: string,
  scale = 2
): Promise<string> {
  const { width, height } = extractSvgDimensions(svgString);
  const pad = 24;
  const outWidth = Math.max(1, Math.round((width + pad * 2) * scale));
  const outHeight = Math.max(1, Math.round((height + pad * 2) * scale));

  // Ensure explicit width/height attributes on root SVG so the browser rasterizes cleanly
  let preparedSvg = svgString;
  if (!preparedSvg.includes('xmlns="http://www.w3.org/2000/svg"')) {
    preparedSvg = preparedSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(preparedSvg, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (svgEl) {
    svgEl.setAttribute('width', String(width));
    svgEl.setAttribute('height', String(height));
    if (!svgEl.getAttribute('viewBox')) {
      svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }
    preparedSvg = new XMLSerializer().serializeToString(svgEl);
  }

  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preparedSvg)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to rasterize SVG image'));
    image.src = encoded;
  });

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.scale(scale, scale);
  ctx.drawImage(img, pad, pad, width, height);

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

/**
 * Renders a Mermaid diagram specifically for PNG export with `htmlLabels: false`
 * so `<foreignObject>` never taints the HTML5 canvas.
 */
export async function exportMermaidToPngBase64(
  code: string,
  theme: DiagramTheme
): Promise<string> {
  const { svg } = await renderMermaidSvg(code, theme, { htmlLabels: false });
  if (!svg) throw new Error('Diagram is empty');
  const bg = theme === 'dark' ? '#18181b' : '#ffffff';
  return svgStringToPngBase64(svg, bg, 2);
}

function triggerBrowserDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports an SVG string via native Wails SaveFileDialog (with browser download fallback).
 */
export async function saveExportedSvg(
  defaultFilename: string,
  svgString: string
): Promise<string | null> {
  const normalizedName = defaultFilename.endsWith('.svg')
    ? defaultFilename
    : `${defaultFilename}.svg`;

  try {
    const chosenPath = await saveFileDialog('Export SVG', normalizedName);
    if (!chosenPath) return null;
    await saveFileAs(chosenPath, svgString);
    return chosenPath;
  } catch {
    triggerBrowserDownload(normalizedName, new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }));
    return normalizedName;
  }
}

/**
 * Exports a base64-encoded PNG via native Wails SaveFileDialog (with browser download fallback).
 */
export async function saveExportedPng(
  defaultFilename: string,
  pngBase64: string
): Promise<string | null> {
  const normalizedName = defaultFilename.endsWith('.png')
    ? defaultFilename
    : `${defaultFilename}.png`;

  try {
    const chosenPath = await saveFileDialog('Export PNG', normalizedName);
    if (!chosenPath) return null;
    await saveBase64FileAs(chosenPath, pngBase64);
    return chosenPath;
  } catch {
    const binary = atob(pngBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    triggerBrowserDownload(normalizedName, new Blob([bytes], { type: 'image/png' }));
    return normalizedName;
  }
}

export async function copySvgToClipboard(svgString: string): Promise<void> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(svgString);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = svgString;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}
