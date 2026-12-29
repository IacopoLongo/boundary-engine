(function (exports, engine, catalog, nonlinear, geometry) {
  "use strict";

  const TIME_RESOLUTION = Object.freeze({ min: 9, max: 101, initial: 59, step: 2 });
  const circlePoints = 60;
  const meshPoints = 72;

  function catalogLayers(section, direction = "both") {
    const layers = direction === "reverse" ? [] : section.groups.map((group, layer) => ({ group, layer }));
    if (direction !== "forward") {
      [section.reverse, section.reverse.cycle].forEach((group, i) => {
        if (group?.rings?.length) layers.push({ group, layer: -1 - i });
      });
    }
    return layers;
  }

  function contains(loop, [x, y]) {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [ax, ay] = loop[j], [bx, by] = loop[i];
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) inside = !inside;
    }
    return inside;
  }

  function meshContours(rings) {
    return rings.map(ring => {
      const [ox, oy] = ring[0];
      let area = 0;
      let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i], [u, v] = ring[(i + 1) % ring.length];
        area += (x - ox) * (v - oy) - (y - oy) * (u - ox);
        left = Math.min(left, x); right = Math.max(right, x);
        bottom = Math.min(bottom, y); top = Math.max(top, y);
      }
      const depth = rings.filter(other => other !== ring && contains(other, ring[0])).length;
      return {
        depth, left, bottom, right, top,
        points: geometry.resample(area < 0 ? [...ring].reverse() : ring, meshPoints),
      };
    });
  }

  function alignRing(earlier, later) {
    let bestOffset = 0, best = Infinity;
    for (let offset = 0; offset < meshPoints; offset++) {
      let cost = 0;
      for (let i = 0; i < meshPoints; i++) {
        const [x, y] = earlier[i], [u, v] = later[(i + offset) % meshPoints];
        cost += (x - u) ** 2 + (y - v) ** 2;
      }
      if (cost < best) {
        best = cost;
        bestOffset = offset;
      }
    }
    return later.slice(bestOffset).concat(later.slice(0, bestOffset));
  }

  function catalogueMesh(slices) {
    const layers = slices.map(slice => catalogLayers(slice));
    const contours = layers.map(items => new Map(items.map(({ group, layer }) => [layer, meshContours(group.rings)])));
    const components = [];
    const groupLabels = new Map();
    for (const items of layers) {
      for (const { group, layer } of items) {
        if (group.label) groupLabels.set(layer, group.label);
      }
    }
    const roleCounts = new Map();
    const spans = [];
    for (let k = 1; k < contours.length; k++) {
      const strips = [];
      const gaps = [];
      for (const [layer, previous] of contours[k - 1]) {
        const next = contours[k].get(layer) ?? [];
        // A single contour at each nesting depth can translate without overlapping its old location.
        const match = (a, b) => a.depth === b.depth &&
          ((previous.filter(c => c.depth === a.depth).length === 1 && next.filter(c => c.depth === b.depth).length === 1) ||
          (a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top));
        let matched = 0;
        for (const a of previous) {
          const candidates = next.filter(b => match(a, b));
          if (candidates.length !== 1 || previous.filter(c => match(c, candidates[0])).length !== 1) continue;
          const b = candidates[0];
          if (!a.component) {
            const role = `${layer}-${a.depth % 2}`;
            const number = (roleCounts.get(role) ?? 0) + 1;
            roleCounts.set(role, number);
            a.component = { id: `contour-${role}-${number}`, layer, depth: a.depth, role, number };
            components.push(a.component);
          }
          b.component = a.component;
          strips.push({ layer, component: a.component.id, earlier: a.points, later: alignRing(a.points, b.points) });
          matched++;
        }
        if (matched < Math.max(previous.length, next.length)) gaps.push(layer);
      }
      for (const [layer, next] of contours[k]) {
        if (next.length && !contours[k - 1].has(layer)) gaps.push(layer);
      }
      spans.push({ strips, gaps });
    }
    const componentCounts = new Map();
    for (const { layer } of components) componentCounts.set(layer, (componentCounts.get(layer) ?? 0) + 1);
    const namedComponents = components.map(({ id, layer, depth, role, number }) => {
      const direction = layer < 0 ? "Reversed" : "Forward";
      const group = groupLabels.get(layer);
      const multiple = componentCounts.get(layer) > 1;
      const boundary = multiple ? (depth % 2 ? "inner boundary" : "outer boundary") : "boundary";
      const label = multiple && group ? `${group} · ${boundary}` : group || `${direction} ${boundary}`;
      return { id, layer, label: roleCounts.get(role) > 1 ? `${label} ${number}` : label };
    });
    return { spans, components: namedComponents };
  }

  function section(options, time = options.time) {
    if (options.model === "radial") return engine.solveRadial(options);
    const preset = catalog.getPreset(options.model);
    if (preset) return nonlinear.section(preset, options, time);
    if (options.model === "custom" && !options.entries) {
      return {
        status: "unsupported",
        explanation: "This definition is saved. Boundary certification for custom formulas currently covers homogeneous constant linear systems with rational coefficients.",
      };
    }
    return engine.solveLinear({
      ...options, model: options.model === "custom" ? "constant" : options.model, time,
    });
  }

  function circle(radius) {
    return Array.from({ length: circlePoints }, (_, i) => {
      const theta = 2 * Math.PI * i / circlePoints;
      return [radius * Math.cos(theta), radius * Math.sin(theta)];
    });
  }

  function rings(result) {
    if (result.points) return [result.points.filter((_, i) => i % 3 === 0)];
    return result.inner === null
      ? [circle(result.outer)]
      : [circle(result.outer), circle(result.inner)];
  }

  async function solvePlot(options, current = () => true) {
    if (options.view !== "3d") return section(options);
    const { start, end } = options;
    if (!(Number.isFinite(start) && Number.isFinite(end) && start >= -1e6 && end <= 1e6 && start < end)) {
      return { status: "invalid", explanation: "Enter increasing time bounds within ±1,000,000." };
    }

    const preset = catalog.getPreset(options.model);
    const evolving = options.model === "example" || Boolean(preset?.timeDependent);
    const count = evolving ? options.sections ?? TIME_RESOLUTION.initial : 2;
    if (evolving && !(Number.isInteger(count) && count >= TIME_RESOLUTION.min
        && count <= TIME_RESOLUTION.max && count % 2 === 1)) {
      return { status: "invalid", explanation: "Choose an odd number of time sections from 9 to 101." };
    }
    const spacing = (end - start) / (count - 1);
    const times = Array.from({ length: count }, (_, i) => i === count - 1 ? end : start + spacing * i);
    if (evolving) times[(count - 1) / 2] = start + (end - start) / 2;
    if (times.some((time, i) => i > 0 && time <= times[i - 1])) {
      return { status: "invalid", explanation: "Choose wider time bounds to resolve distinct sections at this spacing." };
    }
    const slices = [];
    let result;
    let radius = 0;
    let delta = 0;
    let step = Infinity;
    let firstRings;
    let forwardRadius = 0, reverseRadius = 0;
    for (let i = 0; i < count; i++) {
      if (!current()) return null;
      const time = times[i];
      if (i === 0 || evolving) {
        result = section(options, time);
        if (!["certified", "estimated"].includes(result.status)) return result;
        if (preset) {
          forwardRadius = Math.max(forwardRadius, result.forwardRadius);
          reverseRadius = Math.max(reverseRadius, result.reverseRadius);
        }
        firstRings = preset ? result.groups.flatMap(group => group.rings) : rings(result);
        radius = Math.max(radius, result.radius);
        if (result.certificate) {
          delta = Math.max(delta, result.delta);
          step = Math.min(step, result.step);
        }
      }
      slices.push({ time, rings: firstRings,
        ...(preset ? { groups: result.groups, reverse: result.reverse, seedCounts: result.seedCounts } : {}) });
      if (evolving && i < count - 1) await new Promise(resolve => setTimeout(resolve, 0));
    }
    // A circular orbit visits the same full ring at every time. Connecting
    // equal spatial angles displays that cylinder without twisting its mesh.
    if (preset) {
      const available = slices.filter(slice => catalogLayers(slice, "reverse").length).length;
      return { ...result, radius, forwardRadius, reverseRadius,
        surface: { slices, start, end, evolving, spacing, available, ...catalogueMesh(slices) } };
    }
    const reversedRings = result.reverse?.status === "certified"
      ? ["outer", "inner"].map(boundary => Array.from({ length: circlePoints }, (_, i) =>
        engine.reversedBoundaryOrbit(result.reverse, boundary, 0, 2 * Math.PI * i / circlePoints).point))
      : [];
    const components = slices[0].rings.map((_, i) => ({
      id: `forward-${i}`, layer: 0,
      label: !Object.hasOwn(result, "inner") ? "Forward boundary" : i === 0 ? "Forward outer boundary" : "Forward inner boundary",
    }));
    reversedRings.forEach((_, i) => components.push({
      id: `reverse-${i}`, layer: -1, label: i === 0 ? "Reversed outer boundary" : "Reversed inner boundary",
    }));
    return {
      ...result, radius, delta, step,
      surface: { slices, start, end, evolving, spacing, reversedRings, components },
    };
  }

  Object.assign(exports, { solvePlot, catalogLayers, TIME_RESOLUTION });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryViews = {}),
  typeof module === "object" ? require("./engine.js") : globalThis.BoundaryEngine,
  typeof module === "object" ? require("./presets.js") : globalThis.BoundaryPresets,
  typeof module === "object" ? require("./nonlinear.js") : globalThis.BoundaryNonlinear,
  typeof module === "object" ? require("./fronts.js") : globalThis.BoundaryFronts);
