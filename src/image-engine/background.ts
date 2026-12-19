export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Perceptually weighted Euclidean RGB distance (max ~765)
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rMean = (r1 + r2) * 0.5;
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

/**
 * Edge-seeded BFS Flood-Fill background removal.
 * Removes connected background regions starting from image edges or a user-clicked seed point,
 * protecting interior matching colors (like a white shirt inside a portrait).
 */
export function removeBackgroundFloodFill(
  source: ImageData,
  seeds: Array<{ x: number; y: number }>,
  tolerance: number, // 0 to 100
  feather: number, // 0 to 100
  defringe: number // 0 to 3
): ImageData {
  const { width, height } = source;
  const dst = new Uint8ClampedArray(source.data);
  const visited = new Uint8Array(width * height);
  const tolDist = 12 + tolerance * 3.1;
  const softRange = Math.max(1, feather * 1.45);

  const queueX = new Int32Array(width * height);
  const queueY = new Int32Array(width * height);
  const queueRefR = new Uint8Array(width * height);
  const queueRefG = new Uint8Array(width * height);
  const queueRefB = new Uint8Array(width * height);
  let head = 0;
  let tail = 0;

  const pushSeed = (sx: number, sy: number) => {
    const x = Math.max(0, Math.min(width - 1, Math.round(sx)));
    const y = Math.max(0, Math.min(height - 1, Math.round(sy)));
    const pIdx = y * width + x;
    if (visited[pIdx]) return;
    visited[pIdx] = 1;
    const i = pIdx * 4;
    queueX[tail] = x;
    queueY[tail] = y;
    queueRefR[tail] = dst[i];
    queueRefG[tail] = dst[i + 1];
    queueRefB[tail] = dst[i + 2];
    tail++;
  };

  for (const s of seeds) {
    pushSeed(s.x, s.y);
  }

  while (head < tail) {
    const x = queueX[head];
    const y = queueY[head];
    const refR = queueRefR[head];
    const refG = queueRefG[head];
    const refB = queueRefB[head];
    head++;

    const pIdx = y * width + x;
    const i = pIdx * 4;
    const d = colorDist(dst[i], dst[i + 1], dst[i + 2], refR, refG, refB);

    if (d <= tolDist) {
      dst[i + 3] = 0;
    } else if (d <= tolDist + softRange) {
      const alphaFactor = (d - tolDist) / softRange;
      dst[i + 3] = Math.min(dst[i + 3], Math.round(alphaFactor * 255));
      continue;
    } else {
      continue;
    }

    // 4-connected neighbor expansion
    const neighbors = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (let n = 0; n < 4; n++) {
      const nx = neighbors[n][0];
      const ny = neighbors[n][1];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const np = ny * width + nx;
      if (visited[np]) continue;
      const ni = np * 4;
      const nd = colorDist(dst[ni], dst[ni + 1], dst[ni + 2], refR, refG, refB);
      if (nd <= tolDist + softRange) {
        visited[np] = 1;
        queueX[tail] = nx;
        queueY[tail] = ny;
        // Slowly adapt reference color for subtle studio lighting gradients
        queueRefR[tail] = nd <= tolDist * 0.45 ? Math.round(refR * 0.92 + dst[ni] * 0.08) : refR;
        queueRefG[tail] = nd <= tolDist * 0.45 ? Math.round(refG * 0.92 + dst[ni + 1] * 0.08) : refG;
        queueRefB[tail] = nd <= tolDist * 0.45 ? Math.round(refB * 0.92 + dst[ni + 2] * 0.08) : refB;
        tail++;
      }
    }
  }

  const result = new ImageData(dst, width, height);
  return defringe > 0 ? erodeAlphaEdges(result, defringe) : result;
}

/**
 * Default edge seeds sampled around the top, left, and right borders for studio portrait backdrops.
 */
export function getBorderSeeds(width: number, height: number): Array<{ x: number; y: number }> {
  const seeds: Array<{ x: number; y: number }> = [
    { x: 2, y: 2 },
    { x: width - 3, y: 2 },
    { x: Math.floor(width / 2), y: 2 },
    { x: 2, y: Math.floor(height * 0.25) },
    { x: width - 3, y: Math.floor(height * 0.25) },
    { x: 2, y: Math.floor(height * 0.5) },
    { x: width - 3, y: Math.floor(height * 0.5) },
  ];
  return seeds;
}

/**
 * Global chroma / color-key background removal.
 */
export function removeBackgroundColorKey(
  source: ImageData,
  targetHex: string,
  tolerance: number,
  feather: number,
  defringe: number
): ImageData {
  const target = hexToRgb(targetHex);
  const dst = new Uint8ClampedArray(source.data);
  const tolDist = 10 + tolerance * 3.4;
  const softRange = Math.max(1, feather * 1.5);

  for (let i = 0; i < dst.length; i += 4) {
    const d = colorDist(dst[i], dst[i + 1], dst[i + 2], target.r, target.g, target.b);
    if (d <= tolDist) {
      dst[i + 3] = 0;
    } else if (d <= tolDist + softRange) {
      const alphaFactor = (d - tolDist) / softRange;
      dst[i + 3] = Math.min(dst[i + 3], Math.round(alphaFactor * 255));
    }
  }

  const result = new ImageData(dst, source.width, source.height);
  return defringe > 0 ? erodeAlphaEdges(result, defringe) : result;
}

/**
 * Erode fringe alpha pixels by 1–3 passes to eliminate bright background haloing.
 */
export function erodeAlphaEdges(imageData: ImageData, passes: number): ImageData {
  const { width, height } = imageData;
  let current = new Uint8ClampedArray(imageData.data);

  for (let p = 0; p < Math.min(3, passes); p++) {
    const next = new Uint8ClampedArray(current);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const a = current[idx + 3];
        if (a === 0) continue;
        const minNeighbor = Math.min(
          current[((y - 1) * width + x) * 4 + 3],
          current[((y + 1) * width + x) * 4 + 3],
          current[(y * width + (x - 1)) * 4 + 3],
          current[(y * width + (x + 1)) * 4 + 3]
        );
        if (minNeighbor === 0) {
          next[idx + 3] = Math.round(a * 0.35);
        }
      }
    }
    current = next;
  }

  return new ImageData(current, width, height);
}

/**
 * Composite foreground ImageData over a solid background color (or leave transparent if 'transparent').
 */
export function compositeOverColor(source: ImageData, bgHex: string): ImageData {
  if (bgHex === 'transparent' || !bgHex) {
    return new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
  }
  const bg = hexToRgb(bgHex);
  const dst = new Uint8ClampedArray(source.data);
  for (let i = 0; i < dst.length; i += 4) {
    const a = dst[i + 3] / 255;
    dst[i] = Math.round(dst[i] * a + bg.r * (1 - a));
    dst[i + 1] = Math.round(dst[i + 1] * a + bg.g * (1 - a));
    dst[i + 2] = Math.round(dst[i + 2] * a + bg.b * (1 - a));
    dst[i + 3] = 255;
  }
  return new ImageData(dst, source.width, source.height);
}
