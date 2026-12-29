(function (exports, engine, catalog, geometry) {
  "use strict";
  const { circle } = geometry;

  function stuartLandau(p, rho, time, history) {
    const growth = t => p.signal === "two-tone" ? 1 + 0.3 * Math.cos(t) + 0.15 * Math.cos(Math.SQRT2 * t)
      : 1 + p.amplitude * Math.cos(t);
    const explanation = "The two scalar extremal equations use radial controls of magnitude ρ. A positive inner radius bounds a hole around the origin.";
    if (!p.timeDependent) {
      const peak = 2 / (3 * Math.sqrt(3));
      if (Math.abs(rho - peak) < 1e-14)
        return { status: "uncertain", explanation: "The inner and reversed barriers are too close to tangency for the cubic root test." };
      function root(a, b, level) {
        const f = r => (1 - r*r)*r - level;
        for (let i = 0; i < 80; i++) {
          const mid = (a + b)/2;
          if ((f(mid) > 0) === (f(a) > 0)) a = mid;
          else b = mid;
        }
        return (a + b)/2;
      }
      const outer = root(1, 2 + Math.cbrt(rho), -rho);
      const inner = rho < peak ? root(1 / Math.sqrt(3), 1, rho) : 0;
      const back = rho < peak ? root(0, 1 / Math.sqrt(3), rho) : null;
      return { status: "certified", groups: [{ rings: [circle(outer), ...(inner ? [circle(inner)] : [])], reference: circle(1) }],
        reverse: back === null ? { status: "unavailable", explanation: "Noise exceeds the maximum outward radial drift. The reversed disk around the origin loses its barrier." }
          : { status: "certified", rings: [circle(back)], reference: [[0, 0]], explanation: "The small root of r(1 − r²) = ρ bounds the invariant disk of the reversed inclusion around the repelling origin." },
        explanation: "Radial comparison gives the invariant inflation of the attracting unit cycle. " + explanation };
    }

    // Positive integration time, with the physical clock advancing in direction d.
    function advance(r, t, length, d, control) {
      const n = Math.ceil(length / 0.025), h = length / n;
      const speed = (t, r) => d * (growth(t) - r*r)*r + control;
      for (let i = 0; i < n; i++, t += d*h) {
        const a = speed(t, r), b = speed(t + d*h/2, r + h*a/2);
        const c = speed(t + d*h/2, r + h*b/2), e = speed(t + d*h, r + h*c);
        r += h*(a + 2*b + 2*c + e)/6;
        if (r <= 0 && control < 0) return 0;
        if (!(r >= 0 && r < 30)) return null;
      }
      return r;
    }
    const start = time - history;
    const seed = advance(1, start - 24, 24, 1, 0);
    const r = advance(seed, start, history, 1, 0);
    const outer = advance(seed, start, history, 1, rho);
    const inner = advance(seed, start, history, 1, -rho);
    const back = advance(0, time + history, history, -1, rho);
    return { status: "estimated", history, groups: [{ rings: [circle(outer), ...(inner ? [circle(inner)] : [])], reference: circle(r) }],
      reverse: back === null ? { status: "unavailable", explanation: "The reversed front escaped the radial integration window." }
        : { status: "estimated", rings: [circle(back)], reference: [[0, 0]], explanation: "The reversed radius evolves from the repelling origin, from physical time t + H back to t." },
      explanation: explanation + " The deterministic seed radius is prepared over 24 time units before the noise history." };
  }

  function translatedBautin(time, noise) {
    const base = engine.solveRadial({ mu: "0.3", omega: "1", rho: noise });
    if (base.status !== "certified") return base;
    const u = Math.tanh(time / 4);
    const ring = r => circle(r, 1.2*u, 0.6*(1-u*u));
    const reverse = base.reverse.status === "certified"
      ? { status: "certified", rings: [ring(base.reverse.outer), ring(base.reverse.inner)], reference: ring(base.repeller.radius),
        explanation: "In moving coordinates the reversed inclusion has radial drift −g and angular velocity −1. Its annulus surrounds the deterministic repelling cycle." }
      : { status: "unavailable", explanation: "The deterministic repelling cycle persists. Noise reaches or exceeds a strict reversed radial barrier, or its roots are unresolved." };
    const groups = [{ label: base.inner === null ? "Outer invariant disk" : "Annulus around the attracting cycle",
      rings: [ring(base.outer), ...(base.inner === null ? [] : [ring(base.inner)])],
      reference: ring(Math.sqrt(1 + Math.sqrt(0.3))) }];
    if (base.reverse.status === "certified") {
      // The certified negative minimum also brackets the small disk of the stable center.
      let left = 0, right = Math.sqrt((3 - Math.sqrt(5.5)) / 5);
      for (let i = 0; i < 70; i++) {
        const r = (left + right) / 2;
        if (engine.radialDrift(r, 0.3) > -base.rho) left = r;
        else right = r;
      }
      groups.push({ label: "Disk around the attracting center", rings: [ring((left + right)/2)],
        reference: [[1.2*u, 0.6*(1-u*u)]] });
    }
    return { status: "certified", reverse, groups,
      explanation: "Translation by c(t) preserves the noise ball. The outer attracting cycle and the attracting center coexist at zero noise. Circular barriers give the displayed invariant sections." };
  }

  function usesHistory(p) {
    return p.familyId !== "bautin" && !(p.familyId === "stuart-landau" && !p.timeDependent);
  }

  function section(p, options, time = 0) {
    const rho = Number(options.rho), history = options.history ?? 6;
    if (!(Number.isFinite(rho) && rho > 0))
      return { status: "invalid", explanation: "Enter a finite, positive noise radius." };
    if (p.timeDependent && !(Number.isFinite(time) && Math.abs(time) <= 1e6))
      return { status: "invalid", explanation: "Enter an observation time within ±1,000,000." };
    if (usesHistory(p) && !(Number.isFinite(history) && history >= 0.01 && history <= 40))
      return { status: "invalid", explanation: "Choose a nonlinear history in [0.01, 40] time units." };
    if (p.familyId === "lotka-volterra") {
      const domain = catalog.solvePreset(p, options.rho);
      if (domain.status !== "certified") return domain;
    }
    if (p.familyId !== "bautin" && (rho < 1e-8 || rho > 10))
      return { status: "unsupported", explanation: "The nonlinear plot supports noise radii from 10⁻⁸ to 10." };
    try {
      let result;
      if (p.familyId === "bautin") result = translatedBautin(time, options.rho);
      else if (p.familyId === "stuart-landau") result = stuartLandau(p, rho, time, history);
      else result = geometry.fronts(p, rho, p.timeDependent ? time : 0, history);
      if (!result.groups) return result;
      function extent(groups) {
        let bound = 0;
        for (const group of groups)
          for (const loop of [...(group.rings || []), group.reference || []])
            for (const [x, y] of loop) bound = Math.max(bound, Math.abs(x), Math.abs(y));
        return bound;
      }
      const forwardRadius = extent(result.groups);
      const reverseRadius = extent([result.reverse, result.reverse.cycle].filter(Boolean));
      return { ...result, rho, forwardRadius, reverseRadius, radius: Math.max(forwardRadius, reverseRadius), nonlinear: true };
    } catch (error) {
      return { status: "failed", explanation: error.message };
    }
  }

  Object.assign(exports, { section, usesHistory });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryNonlinear = {}),
  typeof module === "object" ? require("./engine.js") : globalThis.BoundaryEngine,
  typeof module === "object" ? require("./presets.js") : globalThis.BoundaryPresets,
  typeof module === "object" ? require("./fronts.js") : globalThis.BoundaryFronts);

