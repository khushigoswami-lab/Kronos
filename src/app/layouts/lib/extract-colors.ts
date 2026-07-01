"use client";

// Client-side dominant color extraction using Canvas API + k-means (k=3).
// Samples the image at reduced resolution for speed, returns up to 3 hex colors
// sorted by cluster size (most dominant first).

const SAMPLE_SIZE = 64; // downscale longest edge to this many pixels
const K = 3;
const MAX_ITER = 20;

interface RGB {
  r: number;
  g: number;
  b: number;
}

function toHex(c: RGB): string {
  const h = (n: number) => n.toString(16).padStart(2, "0");
  return `#${h(Math.round(c.r))}${h(Math.round(c.g))}${h(Math.round(c.b))}`;
}

function distance(a: RGB, b: RGB): number {
  return (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;
}

function meanRGB(pixels: RGB[]): RGB {
  const sum = pixels.reduce((acc, p) => ({ r: acc.r + p.r, g: acc.g + p.g, b: acc.b + p.b }), { r: 0, g: 0, b: 0 });
  return { r: sum.r / pixels.length, g: sum.g / pixels.length, b: sum.b / pixels.length };
}

function kmeans(pixels: RGB[], k: number): RGB[] {
  // Seed centers evenly across pixel array
  const step = Math.max(1, Math.floor(pixels.length / k));
  let centers: RGB[] = Array.from({ length: k }, (_, i) => ({ ...pixels[i * step] }));

  for (let iter = 0; iter < MAX_ITER; iter++) {
    const clusters: RGB[][] = Array.from({ length: k }, () => []);
    for (const p of pixels) {
      let best = 0;
      let bestD = Infinity;
      for (let j = 0; j < k; j++) {
        const d = distance(p, centers[j]);
        if (d < bestD) { bestD = d; best = j; }
      }
      clusters[best].push(p);
    }
    const next = centers.map((c, i) => (clusters[i].length > 0 ? meanRGB(clusters[i]) : c));
    // Check convergence
    if (next.every((c, i) => distance(c, centers[i]) < 1)) break;
    centers = next;
  }
  return centers;
}

function sampleImage(img: HTMLImageElement): RGB[] {
  const canvas = document.createElement("canvas");
  const scale = SAMPLE_SIZE / Math.max(img.naturalWidth, img.naturalHeight);
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const pixels: RGB[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // skip transparent
    pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }
  return pixels;
}

/**
 * Extract up to 3 dominant hex colors from an HTMLImageElement.
 * Returns [primary, secondary, accent] (most → least dominant).
 * Falls back to fewer colors if image is very small.
 */
export function extractDominantColors(img: HTMLImageElement): [string, string, string] {
  const pixels = sampleImage(img);
  if (pixels.length === 0) return ["#C41230", "#1A1A2E", "#F5A623"];

  const k = Math.min(K, pixels.length);
  const centers = kmeans(pixels, k);

  // Sort by approximate luminance (darkest first — good for bg→accent ordering)
  const sorted = [...centers].sort((a, b) => {
    const lumA = 0.299 * a.r + 0.587 * a.g + 0.114 * a.b;
    const lumB = 0.299 * b.r + 0.587 * b.g + 0.114 * b.b;
    return lumA - lumB;
  });

  const fallbacks: RGB[] = [{ r: 196, g: 18, b: 48 }, { r: 26, g: 26, b: 46 }, { r: 245, g: 166, b: 35 }];
  const out = Array.from({ length: 3 }, (_, i) => toHex(sorted[i] ?? fallbacks[i]));
  return out as [string, string, string];
}
