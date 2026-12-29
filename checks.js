"use strict";

const assert = require("node:assert/strict");
const { exampleMatrix, linearCertificate, sampleSupportPoints, maxDifference, solveLinear, radialDrift, solveRadial } = require("./engine.js");

function close(actual, expected, tolerance, description) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${description}: got ${actual}, expected ${expected} ± ${tolerance}`);
}

function linear(overrides) {
  return solveLinear({ model: "constant", entries: [-1, 0, 0, -1], rho: 1, time: 0, history: 16, ...overrides });
}

const directions = 150;
const history = 10;
const referenceStep = 0.0025;
const sectionTimes = [-20, 0, 20];
for (const [section, time] of sectionTimes.entries()) {
  const view = linear({ model: "example", rho: 1, time, history });
  assert.equal(view.status, "certified");
  assert.equal(view.directions, directions);
  const reference = sampleSupportPoints(exampleMatrix, time, history, history / referenceStep, directions);
  const fine = sampleSupportPoints(exampleMatrix, time, history, 16000, directions);
  const coarse = sampleSupportPoints(exampleMatrix, time, history, 2000, directions);
  const refinedDifference = maxDifference(view.points, fine);
  const referenceDifference = maxDifference(coarse, reference);
  assert.ok(refinedDifference < 3e-8);
  assert.ok(referenceDifference < 3e-7);
  close(view.tail, 2.75e-8, 1e-10, "example tail bound");
  assert.ok(view.points[0][0] > 0 && view.points[0][0] < 0.2);
  assert.ok(maxDifference(view.points, view.points.map((_, i) => view.points[(i + 75) % 150].map(v => -v))) < 1e-12);
  console.log(`PASS Example 4.13 ${"ABC"[section]} (t=${time}): x(e₁)=(${view.points[0].map(x => x.toFixed(8)).join(", ")}), Δ(.005,.0025)=${referenceDifference.toExponential(3)}, Δ(UI,.000625)=${refinedDifference.toExponential(3)}`);
}

const a = 1.7;
const rho = 0.6;
const disk = linear({ entries: [-a, 0, 0, -a], rho, history: 10 });
assert.equal(disk.status, "certified");
const truncatedRadius = -rho * Math.expm1(-10 * a) / a;
const diskError = Math.max(...disk.points.map(([x, y]) => Math.abs(Math.hypot(x, y) - truncatedRadius)));
assert.ok(diskError < 2e-8);
close(disk.tail, rho * Math.exp(-10 * a) / a, 1e-14, "disk tail");
console.log(`PASS disk L=−1.7I, ρ=.6: max finite-history radius error ${diskError.toExponential(3)}, exact infinite-history radius ${rho / a}`);

// The second row of exp(uL) is exactly (0, exp(-2u)) for this triangular L.
// The e₂ support point also has a known first coordinate because the
// maximizing control is e₂ at every past time.
const nonnormal = linear({ entries: [-1, 3, 0, -2] });
assert.equal(nonnormal.status, "certified");
const e2 = sampleSupportPoints(() => [-1, 3, 0, -2], 0, 16, 2000, 4)[1];
const integral1 = -Math.expm1(-16);
const integral2 = -Math.expm1(-32) / 2;
close(e2[0], 3 * (integral1 - integral2), 3e-8, "nonnormal x₁ at e₂");
close(e2[1], integral2, 3e-8, "nonnormal x₂ at e₂");
const nonnormalFine = sampleSupportPoints(() => [-1, 3, 0, -2], 0, 16, 6400, directions);
const nonnormalDelta = maxDifference(nonnormal.points, nonnormalFine);
assert.ok(nonnormalDelta < 2e-7);
assert.ok(nonnormal.certificate.transient > 3);
console.log(`PASS nonnormal L=[−1 3; 0 −2]: analytic e₂ point and Δ(UI,.0025)=${nonnormalDelta.toExponential(3)}`);

for (const entries of [[1, 0, 0, -1], [0, 0, 0, -1], [0, -1, 1, 0], [1, -3, 3, 1]]) {
  assert.equal(linear({ entries }).status, "excluded");
}
assert.equal(linearCertificate("constant", [1, "1.00000000000000001", -1, -1]).status, "excluded");
assert.equal(linearCertificate("constant", [1, "1.00000000000000001", -1, "-1.000000000000000005"]).status, "certified");
assert.equal(linear({ model: "custom" }).status, "unsupported");
assert.equal(linear({ rho: 0 }).status, "invalid");
assert.equal(linear({ entries: ["", 0, 0, -1] }).status, "invalid");
assert.equal(linear({ entries: [-1e8, 0, 0, -1], history: 100 }).status, "failed");
console.log("PASS unstable real and complex spectra, zero and imaginary eigenvalues, decimal cancellation, invalid input, unsupported input and integration budget");

const annulus = solveRadial({ mu: 0.6, rho: 0.2, omega: 1 });
assert.equal(annulus.status, "certified");
close(radialDrift(annulus.deterministicOuter, annulus.mu), 0, 1e-14, "zero-noise outer cycle");
assert.ok(1 < annulus.inner && annulus.inner < annulus.outer);
close(radialDrift(annulus.inner, 0.6), 0.2, 1e-11, "inner barrier equality");
close(radialDrift(annulus.outer, 0.6), -0.2, 1e-11, "outer barrier equality");
assert.ok(radialDrift(annulus.inner - 0.01, 0.6) > 0.2);
assert.ok(radialDrift(annulus.inner + 0.01, 0.6) < 0.2);
assert.ok(radialDrift(annulus.outer + 0.01, 0.6) < -0.2);
const reverseRotation = solveRadial({ mu: 0.6, rho: 0.2, omega: -7 });
assert.equal(reverseRotation.inner, annulus.inner);
assert.equal(reverseRotation.outer, annulus.outer);
console.log(`PASS radial annulus (μ=.6, ρ=.2, ω=1): [${annulus.inner.toFixed(9)}, ${annulus.outer.toFixed(9)}], both barriers and adjacent signs checked`);

const radialDisk = solveRadial({ mu: 0.1, rho: 0.2, omega: 1 });
assert.equal(radialDisk.status, "certified");
assert.equal(radialDisk.inner, null);
assert.ok(radialDisk.positivePeak < 0.2);
close(radialDrift(radialDisk.outer, 0.1), -0.2, 1e-11, "disk outer barrier equality");
assert.ok(radialDrift(radialDisk.outer + 0.01, 0.1) < -0.2);
console.log(`PASS radial disk (μ=.1, ρ=.2, ω=1): R=${radialDisk.outer.toFixed(9)}, max g=${radialDisk.positivePeak.toFixed(9)} < ρ`);

const tangent = solveRadial({ mu: 3.83203125, rho: 4.39453125, omega: 0 });
assert.equal(tangent.status, "certified");
assert.ok(tangent.tangent);
assert.equal(tangent.inner, 1.25);
assert.equal(radialDrift(tangent.inner, tangent.mu), tangent.rho);
assert.ok(radialDrift(tangent.inner - 0.001, tangent.mu) < tangent.rho);
const nearTangent = solveRadial({ mu: 3.83203125, rho: "4.39453125000000000001", omega: 0 });
assert.equal(nearTangent.status, "certified");
assert.equal(nearTangent.inner, null);

// At μ = −.4110565185546875 the local maximum is at r = .9375. Its
// negative drift touches the disk threshold at the larger root.
const outerTangent = solveRadial({ mu: "-0.4110565185546875", rho: "0.399112701416015625", omega: 0 });
assert.equal(outerTangent.status, "certified");
assert.equal(outerTangent.outer, 0.9375);
const belowOuterPeak = solveRadial({ mu: "-0.4110565185546875", rho: 0.39, omega: 0 });
const aboveOuterPeak = solveRadial({ mu: "-0.4110565185546875", rho: 0.41, omega: 0 });
assert.ok(belowOuterPeak.outer < 0.9375 && aboveOuterPeak.outer > 0.9375);
for (const mu of [-1, -0.8, 0]) {
  const view = solveRadial({ mu, rho: 0.2, omega: 0 });
  assert.equal(view.status, "certified");
  assert.equal(view.inner, null);
  assert.equal(view.deterministicOuter, mu === 0 ? 1 : null);
  close(radialDrift(view.outer, mu), -0.2, 1e-11, "nonpositive μ outer root");
}
assert.equal(solveRadial({ mu: 0, rho: 0, omega: 0 }).status, "invalid");
assert.equal(solveRadial({ mu: 0, rho: "1e-11", omega: 0 }).status, "unsupported");
console.log("PASS radial tangent inner and outer barriers, nearby branch changes, monotone drift, input limits and rotation independence");

const { validateSystem } = require("./formulas.js");
const { solvePlot, TIME_RESOLUTION } = require("./views.js");
const { reversedBoundaryOrbit } = require("./engine.js");
const { presets } = require("./presets.js");

const boundaryCalculations = {
  "van-der-pol"(x, y, input) {
    const z = y + Math.atan(x);
    return { drift: [x - x ** 3 / 3 - y, x + input], normal: [x + z / (1 + x * x), z], level: (x * x + z * z) / 2 };
  },
  duffing(x, y, input) {
    const z = y + x / 2;
    return { drift: [y, x - x ** 3 - y + input], normal: [x ** 3 - x + z / 2, z],
      level: z * z / 2 + (x * x - 1) ** 2 / 4 };
  },
  "fitzhugh-nagumo"(x, y, input) {
    return { drift: [x - x ** 3 / 3 - y + input, x - y / 2], normal: [x, y], level: Math.hypot(x, y) };
  },
  "stuart-landau"(x, y, input) {
    const rate = 1 + input - x * x - y * y;
    return { drift: [rate * x - y, x + rate * y], normal: [x, y], level: Math.hypot(x, y) };
  },
};

async function checkPresetCatalog() {
  const { getPreset, solvePreset } = require("./presets.js");
  const { circle, offset, fronts, drift } = require("./fronts.js");
  assert.equal(new Set(presets.map(preset => preset.id)).size, presets.length);
  assert.equal(presets.filter(preset => !preset.timeDependent).length, 5);
  assert.equal(presets.filter(preset => preset.timeDependent && !preset.periodic).length, 4);
  for (const preset of presets) {
    if (!preset.signal && preset.familyId !== "bautin") {
      const [dx1, dx2] = preset.formulas;
      assert.equal(validateSystem({ name: preset.name, dx1, dx2 }).entries, null);
      assert.equal(preset.periodic, /\bcos\(t\)/.test(dx1 + dx2));
    }
    const boundary = boundaryCalculations[preset.familyId];
    if (!boundary) continue;
    for (const rho of [0.2, 1.3]) {
      const region = solvePreset(preset, rho);
      assert.equal(region.status, "certified", preset.name);
      assert.equal(region.region, true);
      const level = region.regionFacts[0][1];
      for (const [x, y] of region.points) {
        for (const phase of [0, Math.PI / 2, Math.PI]) {
          const sample = boundary(x, y, preset.amplitude * Math.cos(phase));
          close(sample.level, level, 1e-12 * level, preset.name + " boundary level");
          const [nx, ny] = sample.normal;
          const [fx, fy] = sample.drift;
          assert.ok((nx * fx + ny * fy) / Math.hypot(nx, ny) + rho < 0, preset.name + " inward noise margin");
        }
      }
    }
  }
  const well = await solvePlot({ model: "duffing", rho: 0.1, history: 6 });
  assert.equal(well.status, "estimated");
  assert.equal(well.groups.length, 2);
  assert.equal(well.reverse.status, "unavailable");
  assert.ok(well.groups[0].rings[0].every(([x]) => x < -0.5));
  assert.ok(well.groups[1].rings[0].every(([x]) => x > 0.5));

  // At small noise, compare a well with its independently integrated linearization.
  const small = await solvePlot({ model: "duffing", rho: 0.001, history: 4 });
  const ellipse = sampleSupportPoints(() => [0, 1, -2, -1], 0, 4, 800, 32);
  let wellError = 0;
  ellipse.forEach(([x, y], i) => {
    const nx = Math.cos(i*Math.PI/16), ny = Math.sin(i*Math.PI/16);
    const support = Math.max(...small.groups[1].rings[0].map(([a,b]) => ((a-1)*nx + b*ny)/0.001));
    wellError = Math.max(wellError, Math.abs(support - x*nx - y*ny));
  });
  assert.ok(wellError < 0.025, "Duffing support in noise units: " + wellError);

  for (const [amount, expected] of [[0.2, 1.2], [-0.2, 0.8]]) {
    const [ring] = offset([circle(1)], amount, 112);
    for (const [x,y] of ring) close(Math.hypot(x,y), expected, 0.002, "Euclidean front offset");
  }
  assert.equal(offset([circle(1)], -1.05, 112).length, 0);
  const oscillator = getPreset("van-der-pol");
  const sample = fronts(oscillator, 0.1, 0, 6);
  const fine = fronts(oscillator, 0.1, 0, 6, 192, 0.1);
  assert.equal(sample.groups[0].rings.length, 2);
  assert.ok(sample.reverse.rings[0].every(([x,y]) => Math.hypot(x,y) < 0.4));
  const nearest = (a,b) => Math.max(...a.map(([x,y]) => Math.sqrt(Math.min(...b.map(([u,v]) => (x-u)**2 + (y-v)**2)))));
  const distances = sample.groups[0].rings.map((ring,i) =>
    Math.max(nearest(ring, fine.groups[0].rings[i]), nearest(fine.groups[0].rings[i], ring)));
  assert.ok(Math.max(...distances) < 0.023, "Van der Pol symmetric sample distances: " + distances);
  const narrow = await solvePlot({ model: "van-der-pol", rho: 0.001 });
  assert.equal(narrow.groups.length, 0);
  assert.equal(narrow.reverse.status, "estimated");
  assert.deepEqual(narrow.seedCounts, { forward: 1, reverse: 1 });
  const ramp = getPreset("generalized-van-der-pol-ramp");
  const [x, y] = [3.1, -0.75];
  for (const time of [-300, 0, 300]) {
    const mu = 0.6 - 0.4 * (1 + Math.tanh(0.01 * time)) / 2;
    const expected = mu * (1 - x**2 + 0.114*x**4 - 0.003*x**6) * y - x + 0.1 * (y - x);
    const [dx, dy] = drift(ramp, time, x, y);
    assert.equal(dx, y);
    close(dy, expected, 1e-14, "generalized Van der Pol drift with signed d");
  }
  const rampOptions = { model: ramp.id, rho: 0.1, history: 6 };
  const early = await solvePlot({ ...rampOptions, time: -300 });
  const late = await solvePlot({ ...rampOptions, time: 300 });
  assert.equal(early.status, "estimated");
  assert.equal(late.status, "estimated");
  assert.equal(early.groups.length, 2);
  assert.equal(late.groups.length, 1);
  assert.ok(early.groups.every(group => group.rings.length === 2));
  const positivePeak = group => Math.max(...group.reference.map(([u]) => u));
  close(positivePeak(early.groups[0]), 5.76, 0.03, "early large-cycle reference");
  close(positivePeak(early.groups[1]), 2.73, 0.03, "early small-cycle reference");
  close(positivePeak(late.groups[0]), 6.01, 0.03, "late large-cycle reference");
  assert.equal(early.reverse.status, "estimated");
  assert.deepEqual(early.reverse.reference, [[0, 0]]);
  assert.equal(early.reverse.cycle.status, "estimated");
  assert.equal(late.reverse.cycle.status, "unavailable");
  assert.equal(late.reverse.status, "estimated");
  const rampSweep = await solvePlot({ ...rampOptions, view: "3d", start: -20, end: 20, sections: 9 });
  const rampMid = await solvePlot({ ...rampOptions, time: 0 });
  assert.deepEqual(rampSweep.surface.slices[4].groups, rampMid.groups);
  assert.notDeepEqual(rampSweep.surface.slices[0].groups, rampSweep.surface.slices[8].groups);
  assert.deepEqual(rampSweep.surface.slices[4].reverse.cycle, rampMid.reverse.cycle);
  const repelling = rampMid.reverse.cycle;
  assert.equal(repelling.status, "estimated");
  assert.equal(repelling.rings.length, 2);
  close(positivePeak(repelling), 4.219, 0.02, "reversed cycle reference");
  assert.ok(positivePeak({ reference: repelling.rings[1] }) < positivePeak(repelling));
  assert.ok(positivePeak({ reference: repelling.rings[0] }) > positivePeak(repelling));
  assert.equal(rampSweep.surface.components.length, 7);
  assert.deepEqual(rampMid.seedCounts, { forward: 2, reverse: 2 });
  assert.deepEqual(late.seedCounts, { forward: 1, reverse: 1 });
  assert.equal(rampSweep.surface.components.filter(c => c.layer === -2).length, 2);
  assert.ok(rampSweep.surface.spans.every(span => span.strips.filter(strip => strip.layer === -2).length === 2));
  assert.ok(rampMid.reverseRadius > 4);
  console.log("PASS reversed cycle inflation preserves both sides, the origin front and matching 3D surfaces");
  console.log("PASS generalized Van der Pol drift, early and late cycle fronts, time reversal and 3D matching");
  const radial = await solvePlot({ model: "stuart-landau", rho: 0.1 });
  const [outer,inner] = radial.groups[0].rings.map(loop => loop[0][0]);
  const back = radial.reverse.rings[0][0][0];
  for (const [r, value] of [[outer,-0.1],[inner,0.1],[back,0.1]])
    close(r*(1-r*r), value, 1e-14, "Stuart–Landau barrier residual");
  assert.ok(back < 1 / Math.sqrt(3) && inner > 1 / Math.sqrt(3) && inner < 1 && outer > 1);
  assert.equal((await solvePlot({ model: "stuart-landau", rho: 0.4 })).reverse.status, "unavailable");

  const model = "stuart-landau-quasiperiodic", t = 0.75, H = 3;
  const driven = await solvePlot({ model, time: t, rho: 0.1, history: H });
  // Independent small-step Euler integration in reversed time, starting in the physical future.
  let rr = 0;
  for (let i=0; i<30000; i++) {
    const physical = t + H - H*i/30000;
    rr += H/30000 * (0.1 - (1 + 0.3*Math.cos(physical) + 0.15*Math.cos(Math.SQRT2*physical) - rr*rr)*rr);
  }
  close(driven.reverse.rings[0][0][0], rr, 2e-6, "nonautonomous reversed section time");
  const sweep = await solvePlot({ model, view: "3d", start: -t, end: t, rho: 0.1, history: H, sections: 9 });
  assert.deepEqual(sweep.surface.slices[8].reverse.rings, driven.reverse.rings);
  assert.notDeepEqual(sweep.surface.slices[0].rings, sweep.surface.slices[8].rings);
  const phased = await solvePlot({ model, time: t + 2*Math.PI, rho: 0.1, history: H });
  assert.ok(Math.abs(phased.groups[0].rings[0][0][0] - driven.groups[0].rings[0][0][0]) > 0.01);
  const moving = await solvePlot({ model: "bautin-transition", view: "3d", start: -4, end: 4, rho: 0.1, sections: 9 });
  for (const slice of moving.surface.slices) {
    const centerDisk = slice.groups[1].rings[0][0][0] - 1.2*Math.tanh(slice.time/4);
    close(radialDrift(centerDisk, 0.3), -0.1, 1e-14, "translated stable-center barrier");
    close(slice.reverse.rings[0][0][0] - 1.2*Math.tanh(slice.time/4), 0.7669190961, 1e-9, "translated reverse outer radius");
    close(slice.groups[0].reference[0][1], 0.6/Math.cosh(slice.time/4)**2, 1e-14, "moving center");
  }
  assert.equal((await solvePlot({ model: "lotka-volterra", rho: "1.000000000000000001" })).status, "unsupported");
  for (const rho of [0.2, 1]) {
    const bound = solvePreset(getPreset("lotka-volterra"), rho);
    const upper = bound.regionFacts[0][1];
    assert.ok(1 - rho >= 0 && 1 + upper*(1 - upper) + rho < 0);
    assert.deepEqual(bound.points, [[0,0], [upper,0], [upper,upper], [0,upper]]);
  }
  assert.equal((await solvePlot({ model: "lotka-volterra", rho: 1 })).status, "estimated");
  assert.equal((await solvePlot({ model, rho: 0 })).status, "invalid");
  assert.equal((await solvePlot({ model, rho: 0.1, history: 0 })).status, "invalid");
  console.log("PASS nonlinear fronts, references, cubic and translated barriers, future-time reversal, phase dependence and domain tests");
  console.log("Van der Pol refinement distances", distances, "Duffing linearization support error (noise units)", wellError);
}

const reversedPreset = solveRadial({ mu: ".3", rho: ".1", omega: 1 });
assert.equal(reversedPreset.status, "certified");
const { repeller, reverse } = reversedPreset;
assert.equal(repeller.kind, "cycle");
close(radialDrift(repeller.radius, .3), 0, 1e-14, "deterministic cycle radius");
close(repeller.exponent, .3 - 1 + 6 * repeller.radius ** 2 - 5 * repeller.radius ** 4, 1e-14, "transverse exponent");
assert.ok(repeller.exponent > 0);
assert.equal(reverse.status, "certified");
close(reverse.inner, .5538843074, 5e-11, "reversed inner radius");
close(reverse.outer, .7669190961, 5e-11, "reversed outer radius");
close(radialDrift(reverse.inner, .3), -.1, 1e-12, "reversed inner barrier");
close(radialDrift(reverse.outer, .3), .1, 1e-12, "reversed outer barrier");
assert.ok(reverse.inner < repeller.radius && repeller.radius < reverse.outer);
assert.ok(-radialDrift(reverse.inner - .01, .3) - .1 > 0);
assert.ok(-radialDrift(reverse.outer + .01, .3) + .1 < 0);

for (const boundary of ["inner", "outer"]) {
  const { point: x, normal: n } = reversedBoundaryOrbit(reverse, boundary, 0, .35);
  const radialUnit = x.map(component => component / reverse[boundary]);
  close(n[0] * radialUnit[0] + n[1] * radialUnit[1], boundary === "inner" ? -1 : 1, 1e-14, "outward normal");
  const step = 1e-5;
  const after = reversedBoundaryOrbit(reverse, boundary, step, .35);
  const before = reversedBoundaryOrbit(reverse, boundary, -step, .35);
  const g = radialDrift(reverse[boundary], .3);
  const reversedVelocity = [-g * radialUnit[0] + x[1] + .1 * n[0], -g * radialUnit[1] - x[0] + .1 * n[1]];
  const normalVelocity = [n[1], -n[0]];
  for (const i of [0, 1]) {
    close((after.point[i] - before.point[i]) / (2 * step), reversedVelocity[i], 1e-9, "reversed spatial ODE");
    close((after.normal[i] - before.normal[i]) / (2 * step), normalVelocity[i], 1e-9, "reversed normal ODE");
  }
}
const highNoise = solveRadial({ mu: ".3", rho: ".3", omega: 1 });
assert.equal(highNoise.reverse.status, "noise");
assert.equal(highNoise.reverse.barrier, "inner");
assert.deepEqual(highNoise.repeller, repeller);
assert.equal(solveRadial({ mu: ".3", rho: ".1", omega: 0 }).repeller.kind, "equilibria");
assert.deepEqual(solveRadial({ mu: ".64453125", rho: ".05859375", omega: 1 }).reverse,
  { status: "degenerate", barrier: "inner" });
assert.equal(solveRadial({ mu: ".64453125", rho: ".05859375000000000001", omega: 1 }).reverse.status, "noise");
for (const mu of [0, 1]) assert.equal(solveRadial({ mu, rho: ".1", omega: 1 }).repeller, null);
console.log(`PASS deterministic cycle r=${repeller.radius.toFixed(10)}, λ=${repeller.exponent.toFixed(10)}; reversed annulus [${reverse.inner.toFixed(10)}, ${reverse.outer.toFixed(10)}], inward barrier signs, rotation at −ω, high noise, tangency, and ω=0`);

async function checkCustomAndSurfaces() {
  const model = validateSystem({ name: "Rational drift", dx1: "-2.*(x1+x2) + x2./3", dx2: "x1.^1 - (2^3/4)*x2" });
  assert.deepEqual(model.entries, ["-2/1", "-5/3", "1/1", "-2/1"]);
  const custom = await solvePlot({ model: "custom", entries: model.entries, rho: 1, history: 16 });
  const matrix = linear({ entries: [-2, -5 / 3, 1, -2] });
  assert.equal(custom.status, "certified");
  assert.ok(maxDifference(custom.points, matrix.points) < 1e-12);
  for (const [dx1, dx2] of [["x1^2", "-x2"], ["-x1+sin(t)*x2", "-x2"], ["0/x1", "-x2"], ["1-x1", "-x2"]]) {
    const definition = validateSystem({ name: "Saved formula", dx1, dx2 });
    assert.equal(definition.entries, null);
    assert.equal((await solvePlot({ model: "custom", entries: null })).status, "unsupported");
  }
  for (const dx1 of ["x1; x2", "fetch(t)", "x1.constructor", "2x1", "x1/0"]) {
    assert.throws(() => validateSystem({ name: "Invalid formula", dx1, dx2: "x2" }), SyntaxError);
  }
  const exactMarginal = validateSystem({
    name: "Zero determinant", dx1: "-x1/3 + 2*x2/7", dx2: "7*x1/9 - 2*x2/3",
  });
  assert.equal(linear({ entries: exactMarginal.entries }).status, "excluded");
  const weaklyStable = validateSystem({
    name: "Positive determinant", dx1: "-x1/3 + 2*x2/7", dx2: "7*x1/9 - (2/3+1e-24)*x2",
  });
  assert.equal(linearCertificate("constant", weaklyStable.entries).status, "certified");
  console.log("PASS formula parsing, exact rational trace/determinant, linear boundary agreement, unsupported drafts and invalid syntax");

  const radialSurface = await solvePlot({ model: "radial", view: "3d", start: -3, end: 9, mu: ".6", rho: ".2", omega: 1 });
  assert.equal(radialSurface.status, "certified");
  assert.deepEqual(radialSurface.surface.slices.map(slice => slice.time), [-3, 9]);
  const [first, last] = radialSurface.surface.slices;
  assert.equal(first.rings.length, 2);
  assert.deepEqual(first.rings, last.rings);
  close(Math.hypot(...first.rings[1][11]), annulus.inner, 1e-13, "extruded inner radius");
  const reversedSurface = await solvePlot({ ...reversedPreset, model: "radial", view: "3d", start: -20, end: 20, sections: 101 });
  assert.equal(reversedSurface.surface.slices.length, 2);
  assert.equal(reversedSurface.surface.reversedRings.length, 2);
  for (const [i, reversedRing] of reversedSurface.surface.reversedRings.entries()) {
    close(Math.hypot(...reversedRing[17]), i === 0 ? reverse.outer : reverse.inner, 1e-14, "reversed cylinder radius");
  }
  const timeOptions = { model: "example", view: "3d", start: -20, end: 20, rho: 1, history: 10 };
  const reference = [-20, 0, 20].map(time => linear({ model: "example", time, rho: 1, history: 10 }).points.filter((_, i) => i % 3 === 0));
  for (const sections of [TIME_RESOLUTION.min, TIME_RESOLUTION.initial, TIME_RESOLUTION.max]) {
    const sweep = await solvePlot({ ...timeOptions, sections });
    assert.equal(sweep.status, "certified");
    assert.equal(sweep.surface.slices.length, sections);
    close(sweep.surface.spacing, 40 / (sections - 1), 1e-14, "section spacing");
    for (const [i, index] of [0, (sections - 1) / 2, sections - 1].entries()) {
      const slice = sweep.surface.slices[index];
      assert.equal(slice.time, [-20, 0, 20][i]);
      assert.equal(slice.rings[0].length, 50);
      assert.ok(maxDifference(slice.rings[0], reference[i]) < 1e-13);
    }
  }
  let checks = 0;
  assert.equal(await solvePlot({ ...timeOptions, sections: TIME_RESOLUTION.max }, () => ++checks === 1), null);
  assert.equal((await solvePlot({ ...timeOptions, sections: 102 })).status, "invalid");
  assert.equal((await solvePlot({ model: "example", view: "3d", start: 5, end: 3 })).status, "invalid");
  console.log("PASS 9/59/101-section sweeps match all three 2D references, cancellation, bounded resolution and forward/reversed cylinder radii");
}

function checkSharedSubmissions() {
  const path = require("node:path");
  const fs = require("node:fs");
  const os = require("node:os");
  const { execFileSync } = require("node:child_process");
  const shared = require("./shared-systems.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boundary-submission-"));
  const catalog = path.join(dir, "shared-systems.json");
  const event = path.join(dir, "issue.json");
  const output = path.join(dir, "output");
  const input = { name: "Rotating contraction", dx1: "-2*x1+x2", dx2: "-x1-2*x2" };
  function run(system, number, expected, bodyOverride) {
    const url = new URL(shared.submissionURL(system));
    const title = url.searchParams.get("title");
    const body = bodyOverride ?? url.searchParams.get("body").replace(/\n/g, "\r\n");
    fs.writeFileSync(event, JSON.stringify({ issue: { title, body, number } }));
    fs.writeFileSync(output, "");
    const before = fs.readFileSync(catalog, "utf8");
    execFileSync(process.execPath, [path.join(__dirname, ".github/scripts/validate-system-submission.js")], {
      cwd: dir, env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output },
    });
    const result = fs.readFileSync(output, "utf8");
    assert.match(result, new RegExp(`^status=${expected}\\n`));
    if (expected !== "eligible") assert.equal(fs.readFileSync(catalog, "utf8"), before);
    return result;
  }
  try {
    fs.writeFileSync(catalog, "[]\n");
    assert.match(run(input, 1, "eligible"), /branch=shared-system-[a-f0-9]{64}/);
    const alternative = { ...input, name: "Equivalent", dx1: "x2-4/2*x1" };
    run(alternative, 2, "duplicate");
    run({ ...input, dx1: "x1" }, 3, "excluded");
    run({ ...input, dx1: "-x1^3" }, 4, "unsupported");
    run(input, 5, "invalid", "Malformed issue text");
    const systems = shared.parseLibrary(JSON.parse(fs.readFileSync(catalog, "utf8")));
    assert.deepEqual(systems.map(system => system.id), ["shared-1"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("PASS shared submissions certify the bounded-noise linear system and reject equivalent, unstable, unsupported and malformed entries");
}

checkCustomAndSurfaces().then(checkPresetCatalog).then(checkSharedSubmissions).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
