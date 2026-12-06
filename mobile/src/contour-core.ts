export type ContourPoint = { x: number; y: number };
export type ContourLine = { from: ContourPoint; to: ContourPoint };
export type ContourTarget = { x: number; y: number };

export type ContourResult = {
  width: number;
  height: number;
  path: string;
  points: ContourPoint[];
  lines: ContourLine[];
  mask: Uint8Array;
  surface: Float32Array;
  confidence: number;
};

export function extractContour(
  data: Uint8Array,
  width: number,
  height: number,
  target: ContourTarget = { x: 0.5, y: 0.5 },
): ContourResult | null {
  if (width < 8 || height < 8 || data.length < width * height * 4) return null;

  const normalizedTarget = {
    x: Math.max(0.04, Math.min(0.96, target.x)),
    y: Math.max(0.04, Math.min(0.96, target.y)),
  };
  const background = floodBackground(data, width, height);
  const borderForeground = new Uint8Array(width * height);
  for (let index = 0; index < borderForeground.length; index += 1) borderForeground[index] = background[index] ? 0 : 1;

  const candidates = [borderForeground, watershedForeground(data, width, height, normalizedTarget, 1.5)];
  let component: Uint8Array | null = null;
  let componentScore = Number.NEGATIVE_INFINITY;

  for (const candidate of candidates) {
    const cleaned = refineMask(candidate, width, height);
    const selected = selectTargetComponent(cleaned, width, height, normalizedTarget);
    if (!selected) continue;
    const score = scoreMask(selected, width, height, normalizedTarget);
    if (boundaryEvidence(selected, data, width, height) < 0.68) continue;
    if (score > componentScore) {
      component = selected;
      componentScore = score;
    }
  }

  if (!component || !Number.isFinite(componentScore)) return null;

  const areaRatio = countMask(component) / (width * height);

  // Clip to the actual occupied pixels, including holes. An outer polygon alone
  // painted handles, gaps, and background islands as though they were the item.
  const path = maskPath(component, width, height);
  const { points, lines } = buildMesh(component, width, height);
  const targetCoverage = coverageAround(component, width, height, normalizedTarget);
  const confidence = Math.max(0, Math.min(1, 0.38 + Math.min(areaRatio, 0.32) + targetCoverage * 0.42));

  return { width, height, path, points, lines, confidence, mask: component, surface: estimateSurface(component, data, width, height) };
}

function watershedForeground(
  data: Uint8Array,
  width: number,
  height: number,
  target: ContourTarget,
  bias: number,
): Uint8Array {
  const targetX = Math.round(target.x * (width - 1));
  const targetY = Math.round(target.y * (height - 1));
  const foregroundSeeds: number[] = [];
  const backgroundSeeds: number[] = [];

  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = targetX + dx;
      const y = targetY + dy;
      if (x > 0 && x < width - 1 && y > 0 && y < height - 1 && dx * dx + dy * dy <= 5) {
        foregroundSeeds.push(y * width + x);
      }
    }
  }

  for (let x = 0; x < width; x += 2) {
    backgroundSeeds.push(x, (height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 2) {
    backgroundSeeds.push(y * width, y * width + width - 1);
  }

  const foregroundCost = minimaxCosts(data, width, height, foregroundSeeds);
  const backgroundCost = minimaxCosts(data, width, height, backgroundSeeds);
  const mask = new Uint8Array(width * height);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      mask[index] = foregroundCost[index] + bias < backgroundCost[index] ? 1 : 0;
    }
  }

  return mask;
}

function minimaxCosts(data: Uint8Array, width: number, height: number, seeds: number[]): Float32Array {
  const costs = new Float32Array(width * height);
  costs.fill(Number.POSITIVE_INFINITY);
  const heap = new MinHeap();

  for (const seed of seeds) {
    if (costs[seed] === 0) continue;
    costs[seed] = 0;
    heap.push(seed, 0);
  }

  while (heap.size > 0) {
    const current = heap.pop();
    if (!current || current.cost !== costs[current.index]) continue;
    const x = current.index % width;
    const y = Math.floor(current.index / width);
    const neighbors = [
      x > 0 ? current.index - 1 : -1,
      x < width - 1 ? current.index + 1 : -1,
      y > 0 ? current.index - width : -1,
      y < height - 1 ? current.index + width : -1,
    ];

    for (const next of neighbors) {
      if (next < 0) continue;
      const nextCost = Math.max(current.cost, colorDistance(data, current.index, next));
      if (nextCost + 0.001 >= costs[next]) continue;
      costs[next] = nextCost;
      // Compare the same float precision when removing the entry from the heap.
      heap.push(next, costs[next]);
    }
  }

  return costs;
}

class MinHeap {
  private entries: { index: number; cost: number }[] = [];

  get size() { return this.entries.length; }

  push(index: number, cost: number) {
    const entry = { index, cost };
    this.entries.push(entry);
    let child = this.entries.length - 1;
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      if (this.entries[parent].cost <= cost) break;
      this.entries[child] = this.entries[parent];
      child = parent;
    }
    this.entries[child] = entry;
  }

  pop() {
    if (!this.entries.length) return undefined;
    const root = this.entries[0];
    const tail = this.entries.pop();
    if (!this.entries.length || !tail) return root;
    let parent = 0;
    while (true) {
      const left = parent * 2 + 1;
      const right = left + 1;
      if (left >= this.entries.length) break;
      const child = right < this.entries.length && this.entries[right].cost < this.entries[left].cost ? right : left;
      if (this.entries[child].cost >= tail.cost) break;
      this.entries[parent] = this.entries[child];
      parent = child;
    }
    this.entries[parent] = tail;
    return root;
  }
}

function floodBackground(data: Uint8Array, width: number, height: number): Uint8Array {
  const size = width * height;
  const background = new Uint8Array(size);
  const queued = new Uint8Array(size);
  const queue = new Int32Array(size);
  const prototypes = borderPrototypes(data, width, height);
  let head = 0;
  let tail = 0;

  function enqueue(index: number) {
    if (queued[index]) return;
    queued[index] = 1;
    queue[tail++] = index;
  }

  for (let x = 0; x < width; x += 1) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }

  while (head < tail) {
    const index = queue[head++];
    background[index] = 1;
    const x = index % width;
    const y = Math.floor(index / width);
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y < height - 1 ? index + width : -1,
    ];

    for (const next of neighbors) {
      if (next < 0 || queued[next]) continue;
      const local = colorDistance(data, index, next);
      const global = prototypeDistance(data, next, prototypes);
      if (global < 70 || (global < 112 && local < 25)) enqueue(next);
    }
  }

  return background;
}

function borderPrototypes(data: Uint8Array, width: number, height: number): number[][] {
  const groups: number[][] = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  const segmentFor = (position: number, length: number) => Math.min(2, Math.floor(position / Math.max(1, length / 3)));

  function add(group: number, index: number) {
    const offset = index * 4;
    groups[group][0] += data[offset];
    groups[group][1] += data[offset + 1];
    groups[group][2] += data[offset + 2];
    groups[group][3] += 1;
  }

  for (let x = 0; x < width; x += 2) {
    const segment = segmentFor(x, width);
    add(segment, x);
    add(3 + segment, (height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 2) {
    const segment = segmentFor(y, height);
    add(6 + segment, y * width);
    add(9 + segment, y * width + width - 1);
  }

  return groups.filter(group => group[3] > 0).map(group => [
    group[0] / group[3],
    group[1] / group[3],
    group[2] / group[3],
  ]);
}

function prototypeDistance(data: Uint8Array, index: number, prototypes: number[][]): number {
  const offset = index * 4;
  let best = Number.POSITIVE_INFINITY;
  for (const color of prototypes) {
    const red = data[offset] - color[0];
    const green = data[offset + 1] - color[1];
    const blue = data[offset + 2] - color[2];
    best = Math.min(best, Math.sqrt(red * red * 0.30 + green * green * 0.59 + blue * blue * 0.11));
  }
  return best;
}

function colorDistance(data: Uint8Array, first: number, second: number): number {
  const a = first * 4;
  const b = second * 4;
  const red = data[a] - data[b];
  const green = data[a + 1] - data[b + 1];
  const blue = data[a + 2] - data[b + 2];
  return Math.sqrt(red * red * 0.30 + green * green * 0.59 + blue * blue * 0.11);
}

function refineMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  let current = mask;
  for (let pass = 0; pass < 2; pass += 1) current = majorityPass(current, width, height, pass === 0 ? 4 : 5);
  return majorityPass(current, width, height, 5);
}

function majorityPass(mask: Uint8Array, width: number, height: number, threshold: number): Uint8Array {
  const next = new Uint8Array(mask.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) count += mask[(y + dy) * width + x];
      }
      next[y * width + x] = count >= threshold ? 1 : 0;
    }
  }
  return next;
}


function selectTargetComponent(
  mask: Uint8Array,
  width: number,
  height: number,
  target: ContourTarget,
): Uint8Array | null {
  const visited = new Uint8Array(mask.length);
  let best: number[] | null = null;
  let bestScore = 0;
  const targetX = target.x * (width - 1);
  const targetY = target.y * (height - 1);
  const targetRadius = Math.max(3, Math.min(width, height) * 0.08);

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;
    const queue = [start];
    const cells: number[] = [];
    visited[start] = 1;
    let targetHits = 0;
    let minimumDistance = Number.POSITIVE_INFINITY;

    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head];
      cells.push(index);
      const x = index % width;
      const y = Math.floor(index / width);
      const distance = Math.hypot(x - targetX, y - targetY);
      minimumDistance = Math.min(minimumDistance, distance);
      if (distance <= targetRadius) targetHits += 1;
      const neighbors = [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y < height - 1 ? index + width : -1,
      ];
      for (const next of neighbors) {
        if (next >= 0 && mask[next] && !visited[next]) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }

    const targetRatio = targetHits / cells.length;
    const proximity = Math.max(0, 1 - minimumDistance / Math.max(width, height));
    const score = cells.length * (0.15 + targetRatio * 5 + proximity * 1.6);
    if (minimumDistance <= targetRadius * 2.2 && score > bestScore) {
      bestScore = score;
      best = cells;
    }
  }

  if (!best) return null;
  const component = new Uint8Array(mask.length);
  for (const index of best) component[index] = 1;
  return component;
}

function scoreMask(mask: Uint8Array, width: number, height: number, target: ContourTarget): number {
  const area = countMask(mask);
  const areaRatio = area / (width * height);
  if (areaRatio < 0.018 || areaRatio > 0.70) return Number.NEGATIVE_INFINITY;

  const targetX = Math.round(target.x * (width - 1));
  const targetY = Math.round(target.y * (height - 1));
  const containsTarget = mask[targetY * width + targetX] === 1;
  if (!containsTarget) return Number.NEGATIVE_INFINITY;
  let borderTouches = 0;
  // Morphology always clears row zero, so inspect the inner border too.
  for (let x = 2; x < width - 2; x += 1) borderTouches += mask[2 * width + x] + mask[(height - 3) * width + x];
  for (let y = 2; y < height - 2; y += 1) borderTouches += mask[y * width + 2] + mask[y * width + width - 3];
  if (borderTouches > (width + height) * 0.08) return Number.NEGATIVE_INFINITY;

  const preferredArea = 1 - Math.min(1, Math.abs(areaRatio - 0.30) / 0.46);
  const targetCoverage = coverageAround(mask, width, height, target);
  const borderPenalty = borderTouches / Math.max(1, width + height);
  return (containsTarget ? 2.4 : 0) + targetCoverage * 1.5 + preferredArea - borderPenalty * 3;
}


function buildMesh(mask: Uint8Array, width: number, height: number) {
  const points: ContourPoint[] = [];
  const lines: ContourLine[] = [];
  const spacing = 4;
  const selected = new Map<string, ContourPoint>();

  for (let y = 2; y < height; y += spacing) {
    for (let x = 2; x < width; x += spacing) {
      if (!mask[Math.min(height - 1, y) * width + Math.min(width - 1, x)]) continue;
      const point = { x, y };
      points.push(point);
      selected.set(`${x},${y}`, point);
    }
  }

  for (const point of points) {
    const right = selected.get(`${point.x + spacing},${point.y}`);
    const down = selected.get(`${point.x},${point.y + spacing}`);
    const diagonal = selected.get(`${point.x + spacing},${point.y + spacing}`);
    for (const other of [right, down, diagonal]) {
      if (other && segmentInside(mask, width, point, other)) lines.push({ from: point, to: other });
    }
  }

  return { points, lines };
}

function segmentInside(mask: Uint8Array, width: number, a: ContourPoint, b: ContourPoint): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
  for (let step = 0; step <= steps; step += 1) {
    const x = Math.round(a.x + (b.x - a.x) * step / steps);
    const y = Math.round(a.y + (b.y - a.y) * step / steps);
    if (!mask[y * width + x]) return false;
  }
  return true;
}

function boundaryEvidence(mask: Uint8Array, data: Uint8Array, width: number, height: number): number {
  let edges = 0;
  let supported = 0;
  for (let y = 3; y < height - 3; y += 1) {
    for (let x = 3; x < width - 3; x += 1) {
      const index = y * width + x;
      if (!mask[index]) continue;
      for (const offset of [-1, 1, -width, width]) {
        if (mask[index + offset]) continue;
        edges += 1;
        // Look either side of the boundary to tolerate antialiasing.
        if (colorDistance(data, index - offset * 2, index + offset * 2) >= 16) supported += 1;
      }
    }
  }
  return edges > 12 ? supported / edges : 0;
}

function maskPath(mask: Uint8Array, width: number, height: number): string {
  const runs: string[] = [];
  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      if (!mask[y * width + x]) { x += 1; continue; }
      const start = x;
      while (x < width && mask[y * width + x]) x += 1;
      runs.push(`M${start} ${y}h${x - start}v1H${start}Z`);
    }
  }
  return runs.join('');
}

function estimateSurface(mask: Uint8Array, data: Uint8Array, width: number, height: number): Float32Array {
  // A visual relief estimate for cloth collision; this is not measured depth.
  const distance = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) distance[i] = mask[i] ? 1000 : 0;
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const i = y * width + x;
    if (mask[i]) distance[i] = Math.min(distance[i], distance[i - 1] + 1, distance[i - width] + 1);
  }
  for (let y = height - 2; y > 0; y -= 1) for (let x = width - 2; x > 0; x -= 1) {
    const i = y * width + x;
    if (mask[i]) distance[i] = Math.min(distance[i], distance[i + 1] + 1, distance[i + width] + 1);
  }
  const surface = new Float32Array(mask.length);
  for (let y = 2; y < height - 2; y += 1) for (let x = 2; x < width - 2; x += 1) {
    const i = y * width + x;
    if (!mask[i]) continue;
    let light = 0;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const p = ((y + dy) * width + x + dx) * 4;
      light += (data[p] * 0.3 + data[p + 1] * 0.59 + data[p + 2] * 0.11) / 255;
    }
    surface[i] = Math.sqrt(distance[i]) * 1.4 + light / 25 * 1.2;
  }
  return surface;
}


function coverageAround(mask: Uint8Array, width: number, height: number, target: ContourTarget): number {
  let total = 0;
  let covered = 0;
  const radiusX = Math.max(2, Math.floor(width * 0.09));
  const radiusY = Math.max(2, Math.floor(height * 0.09));
  const centerX = Math.round(target.x * (width - 1));
  const centerY = Math.round(target.y * (height - 1));
  for (let y = Math.max(0, centerY - radiusY); y <= Math.min(height - 1, centerY + radiusY); y += 1) {
    for (let x = Math.max(0, centerX - radiusX); x <= Math.min(width - 1, centerX + radiusX); x += 1) {
      total += 1;
      covered += mask[y * width + x];
    }
  }
  return total ? covered / total : 0;
}

function countMask(mask: Uint8Array): number {
  let total = 0;
  for (const value of mask) total += value;
  return total;
}
