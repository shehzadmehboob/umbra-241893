import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { km, ms } from "../lib/format";
/** Equal kilometres in both directions at every width. */
function useWidth() {
  const ref = useRef(null);
  const [width, set] = useState(900);
  useLayoutEffect(() => {
    const read = () => ref.current && set(ref.current.clientWidth);
    read();
    const o = new ResizeObserver(read);
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, width];
}
const ticks = (a, b, step = 5) => {
  const out = [];
  for (let n = Math.ceil(a / step) * step; n <= b; n += step) out.push(n);
  return out;
};
export function frame(world, width) {
  const xs = world.stations.map((s) => s.x),
    ys = world.stations.map((s) => s.y);
  const lo = Math.min(
      ...ys,
      ...world.hypotheses.map((h) => h.centre - h.radius),
    ),
    hi = Math.max(...ys, ...world.hypotheses.map((h) => h.centre + h.radius));
  const spanY = hi - lo + 6,
    spanX = Math.max(...xs) - Math.min(...xs) + 9;
  const narrow = width < 700;
  const k = narrow
    ? width / spanX
    : Math.min(width / spanX, Math.max(430, width * 0.36) / spanY);
  const mid = (Math.max(...xs) + Math.min(...xs)) / 2;
  const height = spanY * k;
  return {
    k,
    width,
    height,
    left: mid - width / 2 / k,
    right: mid + width / 2 / k,
    lo: lo - 4,
    hi: hi + 2,
    X: (x) => width / 2 + (x - mid) * k,
    Y: (y) => (hi + 2 - y) * k,
  };
}
export function Sky({
  world,
  candidate,
  time,
  picked,
  saved,
  locked,
  excluded,
  focus,
  onFocus,
}) {
  const [ref, width] = useWidth();
  const f = frame(world, width);
  const h = world.hypotheses[candidate];
  const cx = (world.speed * time) / 1000;
  const step = Math.max(5, Math.ceil(40 / f.k / 5) * 5);
  // On wide screens the readouts sit over the outer sky, so keep it clear.
  const edge = f.width > 1100 ? f.width * 0.29 : 0;
  return (
    <div ref={ref} className="sky">
      <svg
        width={f.width}
        height={f.height}
        role="group"
        aria-label={`Station map in kilometres with candidate ${h.id} at ${ms(time)}. The station list below holds the same information.`}
      >
        <rect
          className="track"
          x="0"
          width={f.width}
          y={f.Y(h.centre + h.radius)}
          height={2 * h.radius * f.k}
        />
        <g className="axis" aria-hidden="true">
          {ticks(f.lo, f.hi, step).map((n) => (
            <g key={"y" + n}>
              <path d={`M${edge} ${f.Y(n)}H${f.width - edge}`} />
              <text x={edge + 4} y={f.Y(n) - 4}>
                {n}
              </text>
            </g>
          ))}
          {ticks(f.left, f.right, step).map((n) => (
            <g key={"x" + n}>
              <path d={`M${f.X(n)} ${f.height - 8}V${f.height}`} />
              <text x={f.X(n)} y={f.height - 12} textAnchor="middle">
                {n}
              </text>
            </g>
          ))}
          <text x={edge + 34} y="14">
            Cross-track y, km
          </text>
          <text x={f.width - 4} y={f.height - 28} textAnchor="end">
            Along-track x, km
          </text>
        </g>
        <circle
          className="shadow"
          cx={f.X(cx)}
          cy={f.Y(h.centre)}
          r={h.radius * f.k}
        />
        {world.stations.map((s) => {
          const inside = Math.hypot(s.x - cx, s.y - h.centre) < h.radius;
          const on = picked.includes(s.id),
            kept = saved.includes(s.id),
            out = excluded.includes(s.id);
          const words = [
            on ? "selected" : "not selected",
            kept && (locked ? "in the locked network" : "in the saved plan"),
            out && "set aside",
            inside && "in shadow now",
          ].filter(Boolean);
          // Put the name on the left when a neighbour or the edge is in the way.
          const crowd = (side) =>
            world.stations.some((n) => {
              const dx = side * (f.X(n.x) - f.X(s.x)),
                dy = Math.abs(f.Y(n.y) - f.Y(s.y));
              return n.id !== s.id && dx > 0 && dx < 62 && dy < 13;
            });
          const flip = f.X(s.x) > f.width - 90 || (crowd(1) && !crowd(-1));
          const stacked = world.stations
            .slice(0, world.stations.indexOf(s))
            .filter((n) => n.x === s.x && n.y === s.y).length;
          return (
            <g
              key={s.id}
              className={
                "station" +
                (on ? " on" : "") +
                (inside ? " dark" : "") +
                (out ? " out" : "") +
                (focus === s.id ? " focus" : "")
              }
              transform={`translate(${f.X(s.x)},${f.Y(s.y)})`}
              role="button"
              tabIndex="0"
              aria-label={`${s.id}, x ${km(s.x)}, y ${km(s.y)}, ${words.join(", ")}`}
              onClick={() => onFocus(s.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onFocus(s.id);
                }
              }}
            >
              <circle className="touch" r="18" />
              {on && !inside && <circle className="glow" r="13" />}
              {kept && (
                <circle className={"ring" + (locked ? " locked" : "")} r="10" />
              )}
              <circle className="light" r={on ? 5.5 : 4} />
              {out && <path className="cross" d="M-7 -7L7 7M7 -7L-7 7" />}
              <text
                x={flip ? -15 : 15}
                textAnchor={flip ? "end" : "start"}
                y={5 + 15 * stacked}
              >
                {s.id}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
export function Timeline({ world, candidate, setCandidate, time, setTime }) {
  const reach =
    Math.max(...world.stations.map((s) => Math.abs(s.x))) +
    Math.max(...world.hypotheses.map((h) => h.radius));
  const edge = Math.ceil((1000 * reach) / world.speed / 100) * 100;
  const [playing, play] = useState(false);
  const now = useRef(time);
  now.current = time;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id;
    const tick = (t) => {
      const next = now.current + (t - last) * 0.6;
      last = t;
      setTime(next > edge ? -edge : Math.round(next));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, edge]);
  return (
    <div className="timeline">
      <button
        type="button"
        className="round"
        aria-pressed={playing}
        onClick={() => play(!playing)}
      >
        {playing ? "Pause" : "Play"}
      </button>
      <label className="cursor">
        <span>Network time {ms(time)}</span>
        <input
          type="range"
          min={-edge}
          max={edge}
          step="10"
          value={time}
          onChange={(e) => {
            play(false);
            setTime(+e.target.value);
          }}
        />
      </label>
      <div className="chips" role="group" aria-label="Candidate shadow">
        {world.hypotheses.map((h, i) => (
          <button
            type="button"
            key={h.id}
            aria-pressed={i === candidate}
            title={`centre ${km(h.centre)}, radius ${km(h.radius)}`}
            onClick={() => setCandidate(i)}
          >
            {h.id}
          </button>
        ))}
      </div>
    </div>
  );
}
/**
 * Chord plot: every reading drawn in the frame of the moving shadow, where a
 * station at time t sits at x - v*t from the disk's centre.
 */
export function Chords({ world, night, candidate }) {
  const [ref, width] = useWidth();
  const h = candidate;
  const rows = night.sites.map((id) => {
    const s = world.stations.find((x) => x.id === id);
    const r = night.effective.find((x) => x.station === id);
    return { s, r };
  });
  const at = (s, t) => (world.speed * t) / 1000 - s.x;
  const reach =
    Math.max(
      h.radius,
      ...rows.flatMap(({ s, r }) =>
        r?.network
          ? [r.network.start, r.network.end].map((t) =>
              Math.min(3 * h.radius, Math.abs(at(s, t))),
            )
          : [0],
      ),
    ) + 2;
  const ys = rows.map(({ s }) => s.y);
  const lo = Math.min(h.centre - h.radius, ...ys) - 2,
    hi = Math.max(h.centre + h.radius, ...ys) + 2;
  const gutter = 100;
  const k = Math.min((width - gutter * 2) / (2 * reach), 460 / (hi - lo));
  const X = (x) => width / 2 + x * k,
    Y = (y) => (hi - y) * k;
  return (
    <div ref={ref} className="sky chords">
      <svg
        width={width}
        height={(hi - lo) * k}
        viewBox={`0 0 ${width} ${(hi - lo) * k}`}
        role="img"
        aria-label={`Corrected readings against candidate ${h.id}. The readings table holds the same values.`}
      >
        <circle className="disk" cx={X(0)} cy={Y(h.centre)} r={h.radius * k} />
        {rows.map(({ s, r }) => (
          <g key={s.id} className={"chord " + (r?.kind ?? "pending")}>
            <text x="0" y={Y(s.y) + 5}>
              {s.id}
            </text>
            {r?.network ? (
              <>
                <path
                  className="view"
                  d={`M${gutter} ${Y(s.y)}H${width - gutter}`}
                />
                <path
                  className="seen"
                  d={`M${X(at(s, r.network.start))} ${Y(s.y)}H${X(at(s, r.network.end))}`}
                />
              </>
            ) : (
              <path
                className={r ? "view" : "wait"}
                d={`M${gutter} ${Y(s.y)}H${width - gutter}`}
              />
            )}
            <text x={width} y={Y(s.y) + 5} textAnchor="end">
              {r
                ? { HIT: "vanished", MISS: "visible", CLOUD: "cloud" }[r.kind]
                : "pending"}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
