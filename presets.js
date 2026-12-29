(function (exports, engine) {
  "use strict";

  const angleCount = 120;

  function outline(pointAt) {
    return Array.from({ length: angleCount }, (_, i) => {
      const angle = 2 * Math.PI * i / angleCount;
      return pointAt(Math.cos(angle), Math.sin(angle));
    });
  }

  function disk(radius) {
    return outline((u, v) => [radius * u, radius * v]);
  }

  function periodicTerm(amplitude) {
    return amplitude ? ` + ${amplitude}*cos(t)` : "";
  }

  function vanDerPol(rho, amplitude) {
    // V = (x₁² + z²)/2 for z = x₂ + atan(x₁).
    const drive = amplitude + rho;
    const c = 16 + 4.5 * rho ** 2 + drive ** 2;
    const b = 2.5 + drive ** 2;
    const xSquared = (9 * b + Math.hypot(9 * b, 6 * Math.sqrt(c + 1))) / 2;
    const zSquared = 2 * (1 + xSquared) * (c + 9 * b ** 2 / 4 + 1);
    const radius = Math.hypot(Math.sqrt(xSquared), Math.sqrt(zSquared)) + 1;
    return {
      points: outline((u, v) => [radius * u, radius * v - Math.atan(radius * u)]),
      facts: [["Lyapunov level V", radius ** 2 / 2]],
    };
  }

  function duffing(rho, amplitude) {
    // V = (x₂ + x₁/2)²/2 + (x₁² − 1)²/4, with V̇ + V/2 ≤ bound.
    const drive = amplitude + 1.5 * rho;
    const bound = 27 * rho ** 4 / 4 + rho ** 2 / 2 + 2 * drive ** 2 + 53 / 32;
    const level = 2 * bound + 1;
    const d = level - 0.25;
    const points = outline((u, v) => {
      const a = u ** 4 / 4;
      const b = (v ** 2 - u ** 2) / 2;
      const discriminant = Math.sqrt(b * b + 4 * a * d);
      const q = b >= 0 ? 2 * d / (b + discriminant) : (discriminant - b) / (2 * a);
      const r = Math.sqrt(q);
      return [r * u, r * (v - u / 2)];
    });
    return { points, facts: [["Lyapunov level V", level]] };
  }

  function fitzHughNagumo(rho, amplitude) {
    // V̇ ≤ 27/16 − r²/2 + (amplitude + ρ)r for V = r²/2.
    const drive = amplitude + rho;
    const radius = drive + Math.hypot(drive, Math.sqrt(27 / 8)) + 0.1;
    return { points: disk(radius), facts: [["Disk radius", radius]] };
  }

  function stuartLandau(rho, amplitude) {
    // ṙ ≤ (a_max − r²)r + ρ.
    const radius = Math.sqrt(2 + amplitude) + Math.cbrt(rho);
    return { points: disk(radius), facts: [["Disk radius", radius]] };
  }

  function lotkaVolterra(rho) {
    const edge = 1 + Math.sqrt(1 + rho);
    return { points: [[0, 0], [edge, 0], [edge, edge], [0, edge]], facts: [["Upper population bound", edge]] };
  }

  const families = {
    "van-der-pol": {
      model: "Van der Pol",
      formulas: amplitude => ["x1 - x1^3/3 - x2", "x1" + periodicTerm(amplitude)],
      description: "Liénard coordinates with μ = 1. The noise ball acts in these displayed coordinates.",
      certificate: "The Lyapunov sublevel is uniformly forward invariant and absorbs every bounded set of initial states.",
      solve: vanDerPol,
    },
    duffing: {
      model: "Duffing",
      formulas: amplitude => ["x2", "x1 - x1^3 - x2" + periodicTerm(amplitude)],
      description: "Double-well oscillator with unit damping.",
      certificate: "The energy sublevel is uniformly forward invariant and absorbs every bounded set of initial states.",
      solve: duffing,
    },
    "fitzhugh-nagumo": {
      model: "FitzHugh–Nagumo",
      formulas: amplitude => ["x1 - x1^3/3 - x2" + periodicTerm(amplitude), "x1 - x2/2"],
      description: "Cubic voltage dynamics with linear recovery.",
      certificate: "The energy estimate gives a uniformly forward-invariant disk that absorbs every bounded set of initial states.",
      solve: fitzHughNagumo,
    },
    "stuart-landau": {
      model: "Stuart–Landau",
      formulas(amplitude) {
        const rate = `(1${periodicTerm(amplitude)} - x1^2 - x2^2)`;
        return [`${rate}*x1 - x2`, `x1 + ${rate}*x2`];
      },
      description: "Cubic Hopf normal form with unit angular velocity.",
      certificate: "Radial comparison gives a uniformly forward-invariant disk that absorbs every bounded set of initial states.",
      solve: stuartLandau,
    },
    "lotka-volterra": {
      model: "Lotka–Volterra (competition with immigration)",
      formulas: () => ["1 + x1*(1 - x1 - 0.4*x2)", "1 + x2*(1 - x2 - 0.4*x1)"],
      description: "Two self-limited competitors with unit immigration. Population domain x₁, x₂ ≥ 0.",
      certificate: "The square is forward invariant for 0 < ρ ≤ 1 and absorbs every bounded set of initial populations in the nonnegative quadrant.",
      maximumNoise: 1,
      limitExplanation: "At a zero population the inward drift is +1. For ρ > 1, an admissible control can drive that population below zero. The nonnegative quadrant trapping certificate applies for 0 < ρ ≤ 1.",
      solve: lotkaVolterra,
    },
  };

  const definitions = [
    ["van-der-pol", 0], ["duffing", 0], ["fitzhugh-nagumo", 0], ["stuart-landau", 0], ["lotka-volterra", 0],
    ["van-der-pol", 0.5], ["duffing", 0.5], ["fitzhugh-nagumo", 0.6], ["stuart-landau", 0.5],
  ];
  const presets = definitions.map(([familyId, amplitude]) => {
    const family = families[familyId];
    const periodic = amplitude !== 0;
    const suffix = familyId === "stuart-landau" ? "periodic growth" : "periodically forced";
    return Object.freeze({
      id: familyId + (periodic ? "-periodic" : ""),
      name: family.model + (periodic ? ` (${suffix})` : ""),
      periodic, timeDependent: periodic, amplitude,
      formulas: Object.freeze(family.formulas(amplitude)),
      description: family.description,
      familyId,
    });
  });
  presets.push(
    { id: "generalized-van-der-pol-ramp", name: "Generalized Van der Pol (tanh ramp)",
      familyId: "generalized-van-der-pol", alpha: 0.114, beta: 0.003, damping: -0.1, timeDependent: true, periodic: false,
      formulas: ["x2", "(0.6 - 0.4*(1 + tanh(0.01*t))/2)*(1 - x1^2 + 0.114*x1^4 - 0.003*x1^6)*x2 - x1 + 0.1*(x2 - x1)"],
      displayFormulas: ["x2", "mu(t)*p(x1)*x2 - x1 + 0.1*(x2 - x1)"],
      displayDefinitions: [["p(x1)", "1 - x1^2 + 0.114*x1^4 - 0.003*x1^6"], ["mu(t)", "0.6 - 0.4*(1+tanh(0.01*t))/2"]],
      description: "Nonperiodic ramp μ(t) = 0.6 − 0.4(1 + tanh(0.01t))/2, with α = 0.114, β = 0.003 and d = −0.1." },
    { id: "stuart-landau-quasiperiodic", name: "Stuart–Landau (quasiperiodic growth)",
      familyId: "stuart-landau", amplitude: 0.45, timeDependent: true, signal: "two-tone",
      formulas: ["(a(t) - r²)*x1 - x2", "x1 + (a(t) - r²)*x2"],
      description: "r² = x₁² + x₂². Growth a(t) = 1 + 0.3 cos(t) + 0.15 cos(√2 t)." },
    { id: "duffing-pulse", name: "Duffing (isolated forcing pulse)",
      familyId: "duffing", amplitude: 0.45, timeDependent: true, signal: "pulse",
      formulas: ["x2", "x1 - x1^3 - x2 + 0.45*(1 - tanh(t/3)^2)"],
      description: "A single smooth pulse drives the double well. The forcing decays in both time directions." },
    { id: "bautin-transition", name: "Bautin normal form (nonperiodic translation)",
      familyId: "bautin", timeDependent: true,
      formulas: ["c₁′(t) + b*z₁ - z₂", "c₂′(t) + z₁ + b*z₂"],
      description: "z = x − c(t), b = 0.3 − (‖z‖² − 1)², c(t) = (1.2 tanh(t/4), 0.6 sech²(t/4)). The attracting and repelling cycles move together." },
  );
  const byId = new Map(presets.map(preset => [preset.id, preset]));

  function getPreset(id) {
    return byId.get(id);
  }

  function solvePreset(preset, inputNoise) {
    const rho = Number(inputNoise);
    if (!(Number.isFinite(rho) && rho > 0)) {
      return { status: "invalid", explanation: "Enter a finite, positive noise radius." };
    }
    const family = families[preset.familyId];
    if (!family) return { status: "unsupported", explanation: "This model uses its own section calculation." };
    const limit = family.maximumNoise;
    try {
      if (limit !== undefined && (rho > limit || (rho === limit && engine.compareDecimals(inputNoise, limit) > 0))) {
        return { status: "unsupported", explanation: family.limitExplanation };
      }
    } catch (error) {
      return { status: "invalid", explanation: error.message };
    }
    const region = family.solve(rho, preset.amplitude);
    const radius = Math.max(...region.points.map(([x, y]) => Math.hypot(x, y)));
    if (!Number.isFinite(radius) || radius > 1e120 || !region.facts.every(([, value]) => Number.isFinite(value))) {
      return { status: "failed", explanation: "The trapping bound exceeds the numerical range at this noise radius." };
    }
    return {
      status: "certified", rho, radius, points: region.points, regionFacts: region.facts,
      region: true, explanation: family.certificate,
    };
  }

  Object.assign(exports, { presets: Object.freeze(presets), getPreset, solvePreset });
})(typeof module === "object" ? module.exports : (globalThis.BoundaryPresets = {}),
  typeof module === "object" ? require("./engine.js") : globalThis.BoundaryEngine);
