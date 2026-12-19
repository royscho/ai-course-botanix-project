/**
 * Places the nodes of the graph page: linked nodes attract each other, all others push apart.
 * Only plain arithmetic and square roots are used, so every computer gets the same picture.
 */
export function layout(ids: string[], links: [string, string][], rounds = 350): Map<string, [number, number]> {
  const at = new Map(ids.map((id, index) => [id, index]));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const size = 1000;
  const x = ids.map(() => random() * size);
  const y = ids.map(() => random() * size);
  const pairs = links.map(([a, b]) => [at.get(a)!, at.get(b)!] as const).filter(([a, b]) => a !== b);
  const degree = ids.map(() => 0);
  for (const [a, b] of pairs) { degree[a]!++; degree[b]!++; }
  const ideal = 0.9 * Math.sqrt((size * size) / ids.length);
  for (let round = 0; round < rounds; round++) {
    const dx = ids.map(() => 0);
    const dy = ids.map(() => 0);
    const push = (a: number, b: number, force: (distance: number) => number) => {
      const ux = x[a]! - x[b]! || 0.01;
      const uy = y[a]! - y[b]! || 0.01;
      const distance = Math.sqrt(ux * ux + uy * uy);
      const strength = force(distance) / distance;
      dx[a]! += ux * strength; dy[a]! += uy * strength;
      dx[b]! -= ux * strength; dy[b]! -= uy * strength;
    };
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) push(a, b, (d) => (ideal * ideal) / d);
    // A hub with many links would pull everything into one point without the weaker pull.
    for (const [a, b] of pairs) push(a, b, (d) => -(d * d) / ideal / Math.sqrt(Math.min(degree[a]!, degree[b]!) || 1));
    const step = (size / 12) * (1 - round / rounds) + 0.5;
    for (let i = 0; i < ids.length; i++) {
      dx[i]! += (size / 2 - x[i]!) * 0.35;
      dy[i]! += (size / 2 - y[i]!) * 0.35;
      const length = Math.sqrt(dx[i]! * dx[i]! + dy[i]! * dy[i]!) || 1;
      const move = Math.min(length, step) / length;
      x[i]! += dx[i]! * move;
      y[i]! += dy[i]! * move;
    }
  }
  const [left, right, top, bottom] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  return new Map(ids.map((id, i) => [id, [Math.round(((x[i]! - left) / (right - left)) * 1400), Math.round(((y[i]! - top) / (bottom - top)) * 1000)]]));
}
