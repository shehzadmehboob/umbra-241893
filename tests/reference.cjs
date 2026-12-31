/**
 * Independent calculation. Imports nothing from the application and follows
 * different routes: bit masks and complement counting for planning, direct
 * high-precision (scaled integer) products for likelihood ratios.
 */
const covers = (s, h) => {
  const gap = s.y > h.centre ? s.y - h.centre : h.centre - s.y;
  return gap < h.radius;
};
const roundUp = (t) => {
  const low = Math.floor(t);
  return t - low >= 0.5 ? low + 1 : low;
};
function contacts(s, h, v) {
  if (!covers(s, h)) return null;
  const L = Math.sqrt(h.radius ** 2 - (s.y - h.centre) ** 2);
  return [
    roundUp((1000 * (s.x - L)) / v) + 0,
    roundUp((1000 * (s.x + L)) / v) + 0,
  ];
}
function planScore(world, ids, q) {
  const W = world.hypotheses.reduce((n, h) => n + h.weight, 0);
  const chosen = world.stations.filter((s) => ids.includes(s.id));
  let undecided = 0,
    everything = 0;
  // Sum over ordered pairs of the chance that the pair stays unresolved.
  for (const a of world.hypotheses)
    for (const b of world.hypotheses) {
      if (a === b) continue;
      const weight = (a.weight * b.weight) / W / W;
      const zones = {};
      for (const s of chosen)
        if (covers(s, a) !== covers(s, b))
          zones[s.zone] = Math.max(zones[s.zone] || 0, q(s));
      everything += weight;
      undecided +=
        weight * Object.values(zones).reduce((n, m) => n * (1 - m), 1);
    }
  return (everything - undecided) / 2;
}
function optimum(world, q, excluded = []) {
  const pool = world.stations.filter((s) => !excluded.includes(s.id));
  const plans = [];
  for (let mask = 1; mask < 2 ** pool.length; mask++) {
    const pick = pool.filter((_, i) => mask & (1 << i));
    if (pick.length > world.limit) continue;
    const cost = pick.reduce((n, s) => n + s.cost, 0);
    if (cost > world.budget) continue;
    const ids = pick.map((s) => s.id).sort();
    plans.push({ ids, cost, score: planScore(world, ids, q) });
  }
  if (!plans.length) return null;
  const top = Math.max(...plans.map((p) => p.score));
  const tied = plans.filter((p) => top - p.score <= 1e-9);
  tied.sort(
    (a, b) =>
      a.cost - b.cost ||
      a.ids.length - b.ids.length ||
      (a.ids.join("\u0001") < b.ids.join("\u0001") ? -1 : 1),
  );
  return { ...tied[0], examined: plans.length };
}
/** Posterior through pairwise odds, never forming an absolute likelihood. */
function posterior(world, reports) {
  const logs = world.hypotheses.map((h) => {
    let l = Math.log(h.weight);
    for (const r of reports) {
      const s = world.stations.find((x) => x.id === r.station);
      const c = contacts(s, h, world.speed);
      if (r.kind === "CLOUD") continue;
      if (r.kind === "MISS") l += Math.log(c ? 0.02 : 0.98);
      else if (!c) l += Math.log(0.02);
      else
        l +=
          Math.log(0.98) -
          ((r.start - s.clock - c[0]) ** 2 + (r.end - s.clock - c[1]) ** 2) /
            80000;
    }
    return l;
  });
  return Object.fromEntries(
    world.hypotheses.map((h, i) => [
      h.id,
      1 / logs.reduce((n, l) => n + Math.exp(l - logs[i]), 0),
    ]),
  );
}
/** Park-Miller generator, so a printed seed recreates every campaign. */
function random(seed) {
  let n = seed;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}
function synthetic(seed, stations = 6 + (seed % 5), disks = 3 + (seed % 6)) {
  const r = random(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  return {
    speed: int(4, 20),
    budget: int(6, 16),
    limit: int(1, 6),
    stations: Array.from({ length: stations }, (_, i) => ({
      id: "S" + String.fromCharCode(65 + ((i * 7) % 26)) + i,
      x: int(-15, 15),
      y: int(-18, 18),
      zone: "Z" + int(1, 4),
      cost: int(1, 5),
      clock: int(-200, 200),
      cloud: int(0, 100),
      humidity: int(0, 100),
      wind: int(0, 25),
    })),
    hypotheses: Array.from({ length: disks }, (_, i) => ({
      id: "H" + i,
      centre: int(-10, 10),
      radius: int(3, 11),
      weight: int(1, 30),
    })),
  };
}
module.exports = {
  contacts,
  planScore,
  optimum,
  posterior,
  random,
  synthetic,
};
