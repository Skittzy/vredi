import type { ContourResult } from './contour-core';

type Particle = { x: number; y: number; z: number; floor: number; velocity: number; force: number };
export type Cloth = {
  particles: Particle[];
  springs: [number, number][];
  faces: [number, number, number][];
  elapsed: number;
};
export type ClothFrame = { lines: string; dots: string; contact: string; shades: string[]; opacity: number };

export function createCloth(contour: ContourResult): Cloth {
  const lookup = new Map<string, number>();
  const particles = contour.points.map((point, index) => {
    lookup.set(`${point.x},${point.y}`, index);
    const floor = contour.surface[Math.floor(point.y) * contour.width + Math.floor(point.x)];
    return {
      ...point, floor, velocity: 0, force: 0,
      z: 26 + point.y / contour.height * 8 + Math.sin(point.x * 0.1) * 2,
    };
  });
  const springs: [number, number][] = contour.lines.map(line => [
    lookup.get(`${line.from.x},${line.from.y}`)!, lookup.get(`${line.to.x},${line.to.y}`)!,
  ]);
  const edges = new Set(springs.map(([a, b]) => `${Math.min(a, b)},${Math.max(a, b)}`));
  const connected = (a: number, b: number) => edges.has(`${Math.min(a, b)},${Math.max(a, b)}`);
  const faces: [number, number, number][] = [];
  for (const [i, point] of particles.entries()) {
    const right = lookup.get(`${point.x + 4},${point.y}`);
    const down = lookup.get(`${point.x},${point.y + 4}`);
    const diagonal = lookup.get(`${point.x + 4},${point.y + 4}`);
    if (diagonal === undefined || !connected(i, diagonal)) continue;
    if (right !== undefined && connected(i, right) && connected(right, diagonal)) faces.push([i, right, diagonal]);
    if (down !== undefined && connected(i, down) && connected(down, diagonal)) faces.push([i, diagonal, down]);
  }
  return { particles, springs, faces, elapsed: 0 };
}

export function stepCloth(cloth: Cloth, seconds: number): void {
  // Fixed small timesteps keep coupled springs stable after a slow frame.
  const count = Math.max(1, Math.ceil(Math.min(seconds, 0.06) / (1 / 120)));
  const dt = Math.min(seconds, 0.06) / count;
  for (let step = 0; step < count; step += 1) {
    for (const node of cloth.particles) node.force = -72 - node.velocity * 3.5;
    for (const [a, b] of cloth.springs) {
      const first = cloth.particles[a];
      const second = cloth.particles[b];
      const tension = (second.z - first.z) * 42;
      first.force += tension;
      second.force -= tension;
    }
    for (const node of cloth.particles) {
      node.velocity += node.force * dt;
      node.z += node.velocity * dt;
      if (node.z < node.floor) {
        node.z = node.floor;
        node.velocity = Math.max(0, -node.velocity * 0.12);
      }
    }
    cloth.elapsed += dt;
  }
}

export function settleCloth(cloth: Cloth): void {
  for (const node of cloth.particles) { node.z = node.floor; node.velocity = 0; }
  cloth.elapsed = 4;
}

export function drawCloth(cloth: Cloth): ClothFrame {
  const projected = cloth.particles.map(node => ({
    x: node.x + (node.z - node.floor) * 0.12,
    y: node.y - (node.z - node.floor) * 0.65 - node.floor * 0.23,
  }));
  const xy = (i: number) => `${projected[i].x.toFixed(2)} ${projected[i].y.toFixed(2)}`;
  const lines = cloth.springs.map(([a, b]) => `M${xy(a)}L${xy(b)}`).join('');
  const dots = projected.map((_, i) => `M${xy(i)}h0.01`).join('');
  const contact = cloth.particles.flatMap((node, i) =>
    node.z - node.floor < 0.6 && Math.abs(node.velocity) > 1 ? [`M${xy(i)}h0.01`] : []).join('');
  const shades = Array.from({ length: 6 }, () => '');
  for (const [a, b, c] of cloth.faces) {
    const slope = (cloth.particles[b].z - cloth.particles[a].z) * 0.5
      - (cloth.particles[c].z - cloth.particles[a].z) * 0.7;
    const bucket = Math.max(0, Math.min(5, Math.round(2.5 + slope)));
    shades[bucket] += `M${xy(a)}L${xy(b)}L${xy(c)}Z`;
  }
  return { lines, dots, contact, shades, opacity: Math.min(1, cloth.elapsed / 0.25) };
}
