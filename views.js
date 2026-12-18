(function (exports, engine, catalog, nonlinear) {
  "use strict";

  const TIME_RESOLUTION = Object.freeze({ min: 9, max: 101, initial: 21, step: 2 });
  const circlePoints = 60;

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
      slices.push({ time, rings: firstRings, ...(preset ? { groups: result.groups, reverse: result.reverse } : {}) });
      if (evolving && i < count - 1) await new Promise(resolve => setTimeout(resolve, 0));
    }
    // A circular orbit visits the same full ring at every time. Connecting
    // equal spatial angles displays that cylinder without twisting its mesh.
    if (preset) {
      const available = slices.filter(slice => slice.reverse.rings?.length).length;
      return { ...result, radius, forwardRadius, reverseRadius, surface: { slices, start, end, evolving, spacing, available } };
    }
    const reversedRings = result.reverse?.status === "certified"
      ? ["outer", "inner"].map(boundary => Array.from({ length: circlePoints }, (_, i) =>
        engine.reversedBoundaryOrbit(result.reverse, boundary, 0, 2 * Math.PI * i / circlePoints).point))
      : [];
    return {
      ...result, radius, delta, step,
      surface: { slices, start, end, evolving, spacing, reversedRings },
    };
  }

  Object.assign(exports, { solvePlot, TIME_RESOLUTION });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryViews = {}),
  typeof module === "object" ? require("./engine.js") : globalThis.BoundaryEngine,
  typeof module === "object" ? require("./presets.js") : globalThis.BoundaryPresets,
  typeof module === "object" ? require("./nonlinear.js") : globalThis.BoundaryNonlinear);
