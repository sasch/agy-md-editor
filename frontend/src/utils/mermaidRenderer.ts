import mermaid from 'mermaid';
import { copyPNGToClipboard, saveBase64FileAs, saveFileAs, saveFileDialog } from './api';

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

    const config: Record<string, any> = {
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      htmlLabels,
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      flowchart: { htmlLabels, useMaxWidth: false },
      class: { htmlLabels },
      state: { htmlLabels },
      sequence: { useMaxWidth: false },
      gantt: { useMaxWidth: false },
      suppressErrorRendering: true,
    };

    mermaid.initialize(config);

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
 * Replaces any remaining `<foreignObject>` nodes with pure SVG `<text>` elements
 * so `<canvas>.toDataURL()` never throws a SecurityError (tainted canvas) on
 * diagram types that ignore `htmlLabels: false`.
 */
function replaceForeignObjectsWithSvgText(
  svgEl: SVGSVGElement,
  fallbackTextColor: string
): void {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const foreignObjects = Array.from(svgEl.querySelectorAll('foreignObject'));

  for (const fo of foreignObjects) {
    const rawText = (fo.textContent || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const x = parseFloat(fo.getAttribute('x') || '0') || 0;
    const y = parseFloat(fo.getAttribute('y') || '0') || 0;
    const w = parseFloat(fo.getAttribute('width') || '0') || 0;
    const h = parseFloat(fo.getAttribute('height') || '0') || 0;

    if (rawText.length === 0) {
      fo.remove();
      continue;
    }

    const textEl = svgEl.ownerDocument.createElementNS(SVG_NS, 'text');
    const centerX = w > 0 ? x + w / 2 : x;
    const lineHeight = 16;
    const totalTextHeight = rawText.length * lineHeight;
    const startY = h > 0 ? y + (h - totalTextHeight) / 2 + 12 : y + 12;

    textEl.setAttribute('x', String(centerX));
    textEl.setAttribute('y', String(startY));
    textEl.setAttribute('text-anchor', w > 0 ? 'middle' : 'start');
    textEl.setAttribute('fill', fallbackTextColor);
    textEl.setAttribute('font-size', '13');
    textEl.setAttribute(
      'font-family',
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    );

    rawText.forEach((line, idx) => {
      const tspan = svgEl.ownerDocument.createElementNS(SVG_NS, 'tspan');
      tspan.setAttribute('x', String(centerX));
      if (idx > 0) {
        tspan.setAttribute('dy', String(lineHeight));
      }
      tspan.textContent = line;
      textEl.appendChild(tspan);
    });

    fo.replaceWith(textEl);
  }
}

function parseSvgElement(svgString: string): SVGSVGElement | null {
  let prepared = svgString.trim();
  if (!prepared.includes('xmlns="http://www.w3.org/2000/svg"')) {
    prepared = prepared.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  // Repair void HTML tags that Mermaid occasionally emits inside SVG markup
  const xmlSafe = prepared
    .replace(/<br\s*>/gi, '<br/>')
    .replace(/<hr\s*>/gi, '<hr/>');

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlSafe, 'image/svg+xml');
  if (!xmlDoc.querySelector('parsererror')) {
    const svg = xmlDoc.querySelector('svg');
    if (svg) return svg as SVGSVGElement;
  }

  // Fallback: parse via HTML parser (tolerates HTML fragments) then serialize
  const htmlContainer = document.createElement('div');
  htmlContainer.innerHTML = prepared;
  const htmlSvg = htmlContainer.querySelector('svg');
  if (htmlSvg) {
    htmlSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return htmlSvg as SVGSVGElement;
  }
  return null;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Converts an SVG markup string to a crisp PNG base64 string (without data URL prefix).
 */
export async function svgStringToPngBase64(
  svgString: string,
  backgroundColor: string,
  scale = 2
): Promise<string> {
  const { width, height } = extractSvgDimensions(svgString);
  const pad = 24;

  // Clamp scale so huge diagrams stay within safe browser canvas dimension limits (4096px)
  const maxDim = 4096;
  const effectiveScale = Math.min(
    scale,
    maxDim / Math.max(1, width + pad * 2),
    maxDim / Math.max(1, height + pad * 2)
  );
  const outWidth = Math.max(1, Math.round((width + pad * 2) * effectiveScale));
  const outHeight = Math.max(1, Math.round((height + pad * 2) * effectiveScale));

  const isDarkBg =
    backgroundColor.toLowerCase() === '#18181b' ||
    backgroundColor.toLowerCase() === '#121215' ||
    backgroundColor.toLowerCase() === '#09090b';

  let preparedSvg = svgString;
  const svgEl = parseSvgElement(svgString);
  if (svgEl) {
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svgEl.setAttribute('width', String(width));
    svgEl.setAttribute('height', String(height));
    if (!svgEl.getAttribute('viewBox')) {
      svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }
    // Strip any leftover foreignObjects so HTML5 canvas export never taints
    replaceForeignObjectsWithSvgText(svgEl, isDarkBg ? '#e4e4e7' : '#18181b');
    preparedSvg = new XMLSerializer().serializeToString(svgEl);
  } else if (!preparedSvg.includes('xmlns="http://www.w3.org/2000/svg"')) {
    preparedSvg = preparedSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const encoded = `data:image/svg+xml;base64,${utf8ToBase64(preparedSvg)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to rasterize SVG image to PNG'));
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
  ctx.scale(effectiveScale, effectiveScale);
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

function base64ToPngBlob(pngBase64: string): Blob {
  const binary = atob(pngBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/png' });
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

  const hasWails =
    typeof window !== 'undefined' &&
    Boolean((window as any)?.go?.main?.App?.SaveFileDialog);

  if (hasWails) {
    const chosenPath = await saveFileDialog('Export SVG', normalizedName);
    if (!chosenPath) return null;
    await saveFileAs(chosenPath, svgString);
    return chosenPath;
  }

  triggerBrowserDownload(
    normalizedName,
    new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
  );
  return normalizedName;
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

  const hasWails =
    typeof window !== 'undefined' &&
    Boolean((window as any)?.go?.main?.App?.SaveFileDialog);

  if (hasWails) {
    const chosenPath = await saveFileDialog('Export PNG', normalizedName);
    if (!chosenPath) return null;
    await saveBase64FileAs(chosenPath, pngBase64);
    return chosenPath;
  }

  triggerBrowserDownload(normalizedName, base64ToPngBlob(pngBase64));
  return normalizedName;
}

/**
 * Copies a base64-encoded PNG image directly to the OS clipboard.
 * Uses native Go backend clipboard support in Wails desktop (reliable across
 * Windows WebView2 and Linux WebKitGTK), falling back to the Web Clipboard API.
 */
export async function copyPngBase64ToClipboard(pngBase64: string): Promise<void> {
  const hasWailsCopy =
    typeof window !== 'undefined' &&
    Boolean((window as any)?.go?.main?.App?.CopyPNGToClipboard);

  let nativeErr: unknown = null;
  if (hasWailsCopy) {
    try {
      await copyPNGToClipboard(pngBase64);
      return;
    } catch (err) {
      nativeErr = err;
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    const blob = base64ToPngBlob(pngBase64);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return;
  }

  if (nativeErr) {
    throw nativeErr instanceof Error ? nativeErr : new Error(String(nativeErr));
  }
  throw new Error('PNG clipboard copy is not supported in this environment');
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
