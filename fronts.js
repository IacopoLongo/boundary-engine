(function (exports) {
  "use strict";

  function circle(r, x = 0, y = 0) {
    return Array.from({ length: 96 }, (_, i) =>
      [x + r * Math.cos(i * Math.PI / 48), y + r * Math.sin(i * Math.PI / 48)]);
  }

  function resample(loop, count) {
    const arc = [0];
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      arc.push(arc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const length = arc[loop.length];
    let edge = 0;
    return Array.from({ length: count }, (_, i) => {
      const s = i * length / count;
      while (edge < loop.length - 1 && arc[edge + 1] <= s) edge++;
      const a = loop[edge], b = loop[(edge + 1) % loop.length];
      const u = (s - arc[edge]) / (arc[edge + 1] - arc[edge] || 1);
      return [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
    });
  }

  // Offset a filled polygon (including holes) by a Euclidean ball. At a
  // negative offset, extract the eroded interior. Work in grid units.
  function offset(loops, amount, resolution) {
    if (!loops.length) return [];
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (const loop of loops) for (const [x, y] of loop) {
      left = Math.min(left, x); right = Math.max(right, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    }
    const pad = Math.abs(amount);
    const cell = (Math.max(right - left, top - bottom) + 2 * pad) / resolution;
    left -= pad + 2.37 * cell; bottom -= pad + 2.37 * cell;
    const nx = Math.ceil((right + pad - left) / cell) + 3;
    const ny = Math.ceil((top + pad - bottom) / cell) + 3;
    const r = amount / cell, band = Math.abs(r) + 2;
    const field = new Float64Array(nx * ny).fill(band * band);
    const crossings = Array.from({ length: ny }, () => []);
    for (const loop of loops) {
      let a = loop[loop.length - 1];
      for (const b of loop) {
        const ax = (a[0] - left) / cell, ay = (a[1] - bottom) / cell;
        const bx = (b[0] - left) / cell, by = (b[1] - bottom) / cell;
        const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
        a = b;
        if (!length2) continue;
        for (let j = Math.ceil(Math.min(ay, by)); j < Math.max(ay, by); j++) {
          crossings[j].push(ax + (j - ay) * dx / dy);
        }
        const lo = Math.max(0, Math.ceil(Math.min(ax, bx) - band));
        const hi = Math.min(nx - 1, Math.floor(Math.max(ax, bx) + band));
        const jMax = Math.min(ny - 1, Math.floor(Math.max(ay, by) + band));
        for (let j = Math.max(0, Math.ceil(Math.min(ay, by) - band)); j <= jMax; j++) {
          for (let i = lo; i <= hi; i++) {
            const u = Math.max(0, Math.min(1, ((i - ax) * dx + (j - ay) * dy) / length2));
            const dist2 = (i - ax - u * dx) ** 2 + (j - ay - u * dy) ** 2;
            const index = j * nx + i;
            if (dist2 < field[index]) field[index] = dist2;
          }
        }
      }
    }
    for (let j = 0; j < ny; j++) {
      const row = crossings[j].sort((a, b) => a - b);
      let k = 0;
      for (let i = 0; i < nx; i++) {
        while (k < row.length && row[k] <= i) k++;
        const p = j * nx + i;
        field[p] = (k % 2 ? -1 : 1) * Math.sqrt(field[p]) - r;
      }
    }
    // Marching squares. Shared grid edges identify contour vertices exactly.
    const vertices = new Map(), neighbors = new Map();
    function connect(u, v) {
      if (!neighbors.has(u)) neighbors.set(u, []);
      if (!neighbors.has(v)) neighbors.set(v, []);
      neighbors.get(u).push(v); neighbors.get(v).push(u);
    }
    function crossing(p, q, id, edges) {
      if ((field[p] < 0) === (field[q] < 0)) return;
      edges.push(id);
      if (!vertices.has(id)) {
        const u = field[p] / (field[p] - field[q]);
        vertices.set(id, [left + cell * (p % nx + (q === p + 1 ? u : 0)),
          bottom + cell * (Math.floor(p / nx) + (q === p + nx ? u : 0))]);
      }
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const p = j * nx + i, q = p + nx;
      const sign = field[p] < 0;
      if ([p + 1, q, q + 1].every(k => (field[k] < 0) === sign)) continue;
      const edges = [];
      crossing(p, p + 1, 2 * p, edges);
      crossing(p + 1, q + 1, 2 * (p + 1) + 1, edges);
      crossing(q, q + 1, 2 * q, edges);
      crossing(p, q, 2 * p + 1, edges);
      if (edges.length === 4) {
        if (field[p] * field[q + 1] < field[p + 1] * field[q]) edges.push(edges.shift());
        connect(edges[2], edges[3]);
      }
      connect(edges[0], edges[1]);
    }
    const result = [];
    while (neighbors.size) {
      let prev = -1, curr = neighbors.keys().next().value;
      const loop = [];
      while (neighbors.has(curr)) {
        loop.push(vertices.get(curr));
        const [u, v] = neighbors.get(curr);
        neighbors.delete(curr);
        const next = u === prev ? v : u;
        prev = curr; curr = next;
      }
      if (loop.length >= 4) result.push(resample(loop, Math.max(40, loop.length)));
    }
    return result;
  }

  function drift(p, t, x, y) {
    const drive = p.signal === "pulse" ? p.amplitude * (1 - Math.tanh(t / 3) ** 2)
      : p.amplitude ? p.amplitude * Math.cos(t) : 0;
    switch (p.familyId) {
      case "van-der-pol": return [x - x ** 3 / 3 - y, x + drive];
      case "fitzhugh-nagumo": return [x - x ** 3 / 3 - y + drive, x - y / 2];
      case "duffing": return [y, x - x ** 3 - y + drive];
      case "lotka-volterra": return [1 + x * (1 - x - 0.4 * y), 1 + y * (1 - y - 0.4 * x)];
    }
  }

  function flow(p, point, t, duration) {
    let [x, y] = point;
    const n = Math.ceil(Math.abs(duration) / 0.04);
    const h = duration / n;
    for (let i = 0; i < n; i++, t += h) {
      const a = drift(p, t, x, y);
      const b = drift(p, t + h/2, x + h*a[0]/2, y + h*a[1]/2);
      const c = drift(p, t + h/2, x + h*b[0]/2, y + h*b[1]/2);
      const d = drift(p, t + h, x + h*c[0], y + h*c[1]);
      x += h*(a[0] + 2*b[0] + 2*c[0] + d[0])/6;
      y += h*(a[1] + 2*b[1] + 2*c[1] + d[1])/6;
      if (!(Math.abs(x) < 30 && Math.abs(y) < 30)) throw new Error("Front left the numerical window |x₁|, |x₂| < 30.");
    }
    return [x, y];
  }

  const cycles = new Map();
  function referenceCycle(familyId) {
    if (cycles.has(familyId)) return cycles.get(familyId);
    const p = { familyId, amplitude: 0 };
    let a = flow(p, [2, 0], 0, 80), orbit = [];
    for (let i = 0; i < 2000; i++) {
      const b = flow(p, a, 0, 0.025);
      if (a[1] <= 0 && b[1] > 0 && b[0] > 0) {
        if (orbit.length) {
          const cycle = resample(orbit, 192);
          cycles.set(familyId, cycle);
          return cycle;
        }
        const w = -a[1] / (b[1] - a[1]);
        orbit.push([a[0] + w * (b[0] - a[0]), 0]);
      }
      if (orbit.length) orbit.push(b);
      a = b;
    }
    throw new Error("Could not resolve a deterministic return to the section.");
  }

  // Redistribute phase samples while a deterministic loop stretches under forcing.
  function carryCurve(p, loop, start, duration) {
    const n = Math.ceil(Math.abs(duration) / 0.5), h = duration / n;
    for (let i = 0; i < n; i++) {
      loop = resample(loop.map(pt => flow(p, pt, start + i*h, h)), 192);
    }
    return loop;
  }

  function propagate(p, seed, t0, duration, rho, resolution, maxStep) {
    const count = Math.ceil(Math.abs(duration) / maxStep), h = duration / count;
    const move = (loops, t, dt) => loops.map(loop => loop.map(pt => flow(p, pt, t, dt)));
    const fromCycle = seed.length > 1;
    let outer = fromCycle ? [seed] : [], hole = outer;
    for (let i = 0; i < count; i++) {
      const t = t0 + i * h, width = rho * Math.abs(h);
      const evolve = (loops, amount) => move(offset(move(loops, t, h / 2), amount, resolution), t + h / 2, h / 2);
      if (!fromCycle && i === 0) {
        const center = flow(p, seed[0], t, h / 2);
        outer = move([circle(width, ...center)], t + h / 2, h / 2);
      } else {
        outer = evolve(outer, width);
      }
      if (hole.length) hole = evolve(hole, -width);
      if (!outer.length) throw new Error("The advancing front fell below spatial resolution.");
    }
    return { rings: [...outer, ...hole], reference: fromCycle ? carryCurve(p, seed, t0, duration) : seed.map(pt => flow(p, pt, t0, duration)) };
  }

  function fronts(p, rho, time, history, resolution = 112, maxStep = 0.2) {
    const t0 = time - history;
    const oscillator = ["van-der-pol", "fitzhugh-nagumo"].includes(p.familyId);
    const narrow = oscillator && rho < 0.015;
    let seeds;
    if (narrow) seeds = [];
    else if (oscillator) seeds = [referenceCycle(p.familyId)];
    else if (p.familyId === "duffing") seeds = [[[-1, 0]], [[1, 0]]];
    else {
      const u = (1 + Math.sqrt(6.6)) / 2.8;
      seeds = [[[u, u]]];
    }
    if (p.timeDependent) {
      seeds = seeds.map(seed => seed.length > 1 ? carryCurve(p, seed, t0 - 20, 20)
        : seed.map(pt => flow(p, pt, t0 - 20, 20)));
    }
    const groups = seeds.map((seed, i) => {
      const group = propagate(p, seed, t0, history, rho, resolution, maxStep);
      if (p.familyId === "duffing") group.label = i === 0 ? "Front from left well" : "Front from right well";
      return group;
    });
    let reverse = { status: "unavailable", explanation: p.familyId === "duffing"
      ? "The unforced Duffing origin is a saddle. This preset has no identified bounded reversed attractor to initialize."
      : "The positive coexistence equilibrium attracts forward. No reversed attracting target is identified in the population domain." };
    if (oscillator) {
      try {
        const start = time + history;
        const center = flow(p, [0, 0], start + 24, -24);
        const back = propagate(p, [center], start, -history, rho, resolution, maxStep);
        reverse = { status: "estimated", ...back, explanation: p.timeDependent
          ? "The reverse front starts on the response obtained by evolving the origin backward for 24 time units. It is a candidate inflated repeller."
          : "The reverse front starts at the deterministic repelling focus at the origin." };
      } catch (error) {
        reverse = { status: "unavailable", explanation: "Reversed integration unresolved. " + error.message };
      }
    }
    const forwardProblem = narrow ? "The forward cycle band is too narrow for this mesh at ρ < 0.015." : "";
    if (!groups.length && !reverse.rings) return { status: "uncertain", explanation: forwardProblem + " " + reverse.explanation };
    return { status: "estimated", groups, reverse, history, resolution, forwardProblem,
      explanation: narrow ? forwardProblem : oscillator
        ? (p.timeDependent ? "The unforced cycle is evolved under the deterministic drive for 20 time units before noise is applied." : "The two fronts start on the deterministic limit cycle.") + " The outer front expands and the hole erodes at the noise substep."
        : p.familyId === "duffing"
          ? "Each well seeds its own reachable front. Overlapping fronts can represent the same accessible states."
          : "The front starts at the positive coexistence equilibrium." };
  }

  Object.assign(exports, { fronts, circle, offset, flow, resample });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryFronts = {}));

