"use strict";

const byId = (id) => document.getElementById(id);
const form = byId("controls");
const model = byId("model");
const chart = byId("chart");
const ctx = chart.getContext("2d");
for (const preset of BoundaryPresets.presets) {
  const group = byId(preset.timeDependent ? "periodic-presets" : "autonomous-presets");
  group.append(new Option(preset.name, preset.id));
}
const shortcuts = Array.from(document.querySelectorAll("[data-time]"));
const observationByModel = { example: "20" };
const historyByModel = { example: "10", constant: "16", custom: "16" };
const rhoByModel = { example: "1", constant: "1", radial: "0.2", custom: "1" };
const slider = byId("rho-slider");
const timeResolution = byId("time-resolution");
const resolutionLimits = BoundaryViews.TIME_RESOLUTION;
Object.assign(timeResolution, { min: resolutionLimits.min, max: resolutionLimits.max,
  step: resolutionLimits.step, value: resolutionLimits.initial });
const reversedToggle = byId("show-reversed");
const deterministicToggle = byId("show-deterministic");
const boundaryLinesToggle = byId("show-boundary-lines");
let activeModel = model.value;
let view = byId("plot-frame").dataset.view;
let result;
let pinned = null;
let custom = null;
let camera = { ...DEFAULT_CAMERA };
let revision = 0;
let timer;
let worker = null;
let drag = null;
let frame = null;

function numberText(value, precision = 5) {
  if (value === Infinity) return "Unbounded at display precision";
  if (value === 0) return "0";
  const magnitude = Math.abs(value);
  return magnitude < 0.001 || magnitude >= 10000
    ? value.toExponential(precision - 1)
    : String(Number(value.toPrecision(precision)));
}

function facts(items) {
  byId("diagnostics").replaceChildren(...items.map(([name, value]) => {
    const row = document.createElement("div");
    const label = document.createElement("dt");
    const content = document.createElement("dd");
    label.textContent = name;
    content.textContent = value;
    row.append(label, content);
    return row;
  }));
}

function legend(items) {
  byId("legend").replaceChildren(...items.map(([item, style]) => {
    const label = document.createElement("span");
    const swatch = document.createElement("i");
    if (style) swatch.dataset.style = style;
    label.append(swatch, document.createTextNode(item));
    return label;
  }));
}

function tickStep(rawStep) {
  const scale = 10 ** Math.floor(Math.log10(rawStep));
  return [1, 2, 5, 10].find(factor => rawStep <= factor * scale) * scale;
}

function showReversedBoundary() {
  return reversedToggle.checked && result.reverse?.status === "certified";
}

function draw() {
  const { width, height } = chart.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = window.devicePixelRatio || 1;
  chart.width = Math.round(width * pixelRatio);
  chart.height = Math.round(height * pixelRatio);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!["certified", "estimated"].includes(result?.status)) {
    ctx.fillStyle = "#4a605b";
    ctx.fillText(result?.status === "pending" ? "Computing…" : "No geometry available", width / 2, height / 2);
    return;
  }
  const direction = byId("catalog-direction").value;
  let catalogRadius = 0;
  if (result.nonlinear) {
    catalogRadius = direction === "forward" ? result.forwardRadius : direction === "reverse" ? result.reverseRadius : result.radius;
    if (!catalogRadius) {
      ctx.fillStyle = "#4a605b";
      ctx.fillText(direction === "forward" ? "Forward front unresolved at this mesh" : "Reversed front unavailable at this setting", width / 2, height / 2);
      return;
    }
  }
  if (result.surface) {
    drawSurface(ctx, width, height, result.nonlinear ? { ...result, radius: catalogRadius } : result,
      camera, numberText, { showReversed: showReversedBoundary(), direction,
        showDeterministic: deterministicToggle.checked, showLines: boundaryLinesToggle.checked });
    return;
  }

  const cx = width / 2;
  const cy = height / 2;
  const radial = activeModel === "radial";
  const radius = catalogRadius || (radial && pinned ? Math.max(result.radius, pinned.radius) : result.radius);
  const scale = Math.min(width, height) * 0.41 / radius;
  const tick = tickStep(50 / scale);
  const x = (v) => cx + v * scale;
  const y = (v) => cy - v * scale;

  function line(x1, y1, x2, y2, color) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  ctx.fillStyle = "#4a605b";
  for (let i = -Math.floor((cx - 30) / (tick * scale)); x(i * tick) < width - 30; i++) {
    if (i === 0) continue;
    const px = x(i * tick);
    line(px, 0, px, height, "#e1e9e3");
    ctx.fillText(numberText(i * tick, 3), px, height - 13);
  }
  ctx.textAlign = "left";
  for (let i = -Math.floor((cy - 28) / (tick * scale)); y(i * tick) > 28; i++) {
    if (i === 0) continue;
    const py = y(i * tick);
    line(0, py, width, py, "#e1e9e3");
    ctx.fillText(numberText(i * tick, 3), 8, py);
  }
  line(0, cy, width, cy, "#a2b8ad");
  line(cx, 0, cx, height, "#a2b8ad");

  ctx.fillStyle = "#51a38332";
  ctx.strokeStyle = "#136951";
  ctx.lineWidth = 2.5;
  function circle(r) {
    ctx.moveTo(cx + r * scale, cy);
    ctx.arc(cx, cy, r * scale, 0, 2 * Math.PI);
  }
  if (result.nonlinear) {
    for (const { group, color } of catalogLayers(result, direction)) {
      ctx.strokeStyle = color;
      ctx.fillStyle = color + "20";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const loop of group.rings) {
        loop.forEach(([px, py], i) => i ? ctx.lineTo(x(px), y(py)) : ctx.moveTo(x(px), y(py)));
        ctx.closePath();
      }
      ctx.fill("evenodd");
      ctx.stroke();
    }
  } else if (radial) {
    ctx.beginPath();
    circle(result.outer);
    if (result.inner !== null) circle(result.inner);
    ctx.fill("evenodd");
    ctx.stroke();
    if (pinned) {
      ctx.beginPath();
      circle(pinned.outer);
      if (pinned.inner !== null) circle(pinned.inner);
      ctx.strokeStyle = "#82569a";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (showReversedBoundary()) {
      ctx.beginPath();
      circle(result.reverse.outer);
      circle(result.reverse.inner);
      ctx.fillStyle = "#487cc826";
      ctx.fill("evenodd");
      ctx.strokeStyle = "#265bb2";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else {
    ctx.beginPath();
    result.points.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(x(px), y(py));
      else ctx.lineTo(x(px), y(py));
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (deterministicToggle.checked) {
    drawZeroNoise(ctx, result, result, direction, ([px, py]) => [x(px), y(py)], 3.2);
  }
  ctx.fillStyle = "#263e36";
  ctx.textAlign = "right";
  ctx.fillText("x₁", width - 9, cy - 11);
  ctx.textAlign = "left";
  ctx.fillText("x₂", cx + 9, 13);
}

function showStatus() {
  byId("status").value = result.status === "pending" ? "Computing…" : result.status === "estimated" ? "Numerical estimate" : BoundaryEngine.STATUS[result.status];
  byId("status").dataset.kind = result.status;
  if (result.forwardProblem && byId("catalog-direction").value === "forward") {
    byId("status").value = "Forward front unresolved";
    byId("status").dataset.kind = "uncertain";
  }
  if (result.nonlinear && byId("catalog-direction").value === "reverse" &&
      !(result.surface ? result.surface.available : result.reverse.rings?.length)) {
    byId("status").value = "Reversed front unavailable";
    byId("status").dataset.kind = "unsupported";
  }
}

function showLinear() {
  const sweep = result.surface;
  byId("explanation").textContent = "The exact family is invariant and attracts compact sets forward and in pullback Hausdorff distance. "
    + result.explanation
    + (sweep
      ? " The mesh connects finite-history sections sampled at equally spaced terminal normals."
      : " The plotted curve uses finite history and straight segments between sampled support points.");
  chart.setAttribute("aria-label", sweep
    ? "Finite-history attractor boundary surface in x₁, x₂ and t"
    : "Finite-history attractor boundary with equal spatial scales");
  const labels = [["Finite-history boundary"]];
  if (deterministicToggle.checked) labels.push(["Zero-noise equilibrium", "reference"]);
  legend(labels);
  facts([
    ["Decay rate γ", numberText(result.certificate.gamma)],
    ["History H", numberText(result.history)],
    ...(sweep ? [
      ["Displayed sections", String(sweep.slices.length)],
      ["Section spacing Δt", numberText(sweep.spacing)],
    ] : [["Terminal normals", String(result.directions)]]),
    [sweep ? "Smallest integration step" : "Integration step", numberText(result.step)],
    [sweep ? "Max step-halving difference" : "Step-halving difference", numberText(result.delta)],
    ["Omitted-tail bound", result.tail === 0 ? "< 1e−300" : numberText(result.tail)],
  ]);
}

function showNonlinearSection(preset) {
  const sweep = result.surface;
  const direction = byId("catalog-direction").value;
  const showForward = direction !== "reverse";
  const showBack = direction !== "forward";
  const count = sweep ? sweep.available : Number(Boolean(result.reverse.rings));
  const labels = [];
  if (showForward) {
    const generic = result.status === "certified" ? "Forward invariant boundary" : "Forward reachable front";
    result.groups.forEach((g, i) => labels.push([g.label || generic, i ? "inner" : ""]));
  }
  if (showBack && count) labels.push(["Reversed boundary", "reversed-surface"]);
  if (deterministicToggle.checked && ((showForward && result.groups.length) || (showBack && count))) {
    labels.push(["Zero-noise reference", "reference"]);
  }
  legend(labels);
  const parts = [];
  if (showForward) parts.push(result.explanation);
  if (showBack || !result.reverse.rings) {
    if (sweep && count && count < sweep.slices.length) {
      parts.push(`Reversed fronts resolved at ${count} of ${sweep.slices.length} physical times. Gaps mark unresolved sections.`);
    } else parts.push(result.reverse.explanation);
  }
  if (result.status === "estimated" && (showForward || count)) parts.push("Finite-history reachable sections. Increasing H tests sensitivity to initialization.");
  if (sweep) {
    parts.push("The surface interpolates between sampled time sections.");
    if (sweep.spans.some(span => span.gaps.some(layer => layer === -1 ? showBack : showForward))) {
      parts.push("Gaps mark missing sections or ambiguous contour matches. Increasing time resolution can help resolve them.");
    }
  }
  byId("explanation").textContent = parts.join(" ");
  chart.setAttribute("aria-label", preset.name + (sweep ? ", boundary surfaces through physical time" : ", boundary section in the phase plane") + ", " + direction);
  facts([["Noise radius ρ", numberText(result.rho)],
    ...(result.history ? [["History H", numberText(result.history)]] : []),
    ...(result.resolution ? [["Offset grid", result.resolution + " cells across the padded front"]] : []),
    ...(sweep ? [["Displayed sections", String(sweep.slices.length)], ["Section spacing Δt", numberText(sweep.spacing)]] : [])]);
}

function showRadial() {
  const annulus = result.inner !== null;
  const sweep = result.surface;
  const comparison = !sweep && pinned;
  const reversed = showReversedBoundary();
  const labels = sweep ? [
    ["Outer barrier surface"], ...(annulus ? [["Inner barrier surface", "inner"]] : []),
  ] : [
    [annulus ? "Current annulus" : "Current disk"],
    ...(comparison ? [[`Pinned ${pinned.inner === null ? "disk" : "annulus"}, μ = ${numberText(pinned.mu)}, ρ = ${numberText(pinned.rho)}`, "pinned"]] : []),
  ];
  if (reversed) labels.push(["Reversed-time invariant annulus", sweep ? "reversed-surface" : "reversed"]);
  if (deterministicToggle.checked) labels.push(["Zero-noise invariant sets", "reference"]);
  legend(labels);
  chart.setAttribute("aria-label", sweep
    ? `${annulus ? "Inner and outer barrier surfaces" : "Outer barrier surface"} in x₁, x₂ and t${reversed ? ", with reversed annulus surfaces in time s" : ""}`
    : `Concentric ${annulus ? "annulus" : "disk"} with equal spatial scales${comparison ? " and a pinned comparison" : ""}${reversed ? " and a reversed-time invariant annulus" : ""}`);
  const { repeller, reverse } = result;
  facts([
    ["Inner radius · g(r) = +ρ", annulus ? numberText(result.inner, 8) : "No inner barrier"],
    ["Outer radius · g(r) = −ρ", numberText(result.outer, 8)],
    ["max g(r) for r ≥ 0", numberText(result.positivePeak)],
    ...(repeller ? [
      [repeller.kind === "cycle" ? "Deterministic repelling cycle radius" : "Repelling equilibrium circle radius", numberText(repeller.radius, 8)],
      ["Transverse exponent g′", numberText(repeller.exponent)],
    ] : []),
    ...(reverse.status === "certified" ? [
      ["Reversed inner radius · g(r) = −ρ", numberText(reverse.inner, 10)],
      ["Reversed outer radius · g(r) = +ρ", numberText(reverse.outer, 10)],
      ["Reversed angular rate −ω", numberText(reverse.angularVelocity)],
    ] : []),
  ]);
  const diskText = "The outer disk is invariant and attracts trajectories from bounded initial sets in distance to the disk.";
  let geometryText = "The radial drift never reaches +ρ, so no positive inner barrier can trap a concentric annulus.";
  if (annulus) {
    geometryText = result.tangent
      ? "The annulus is invariant at the tangential inner barrier. An inward saturated control can move a trajectory away from that circle starting just inside it."
      : "The annulus is invariant and locally attracts trajectories in distance to the annulus. At the inner circle the drift balances the full inward control.";
  }
  const mesh = sweep ? " The surfaces extend the circular barriers over the selected time interval." : "";
  const barrier = reverse.barrier === "both" ? "both barriers" : `the ${reverse.barrier} barrier`;
  const reversedText = {
    certified: "The reversed drift −f certifies a locally attracting reversed-time invariant annulus. Its boundary trajectories rotate at −ω. Under the original drift, extreme radial controls point out of this annulus at both radii.",
    noise: `The noise radius exceeds the margin at ${barrier} on the increasing branch, so the reversed-annulus test fails.`,
    degenerate: `The reversed annulus reaches an exact tangency at ${barrier}. Strict local attraction is uncertified.`,
    uncertain: "The reversed barrier inequalities hold. The radii could not be resolved at plotting precision.",
    unavailable: "The reversed-annulus test on the increasing branch applies for 0 < μ < 1.",
  }[reverse.status];
  const deterministicText = repeller
    ? repeller.kind === "cycle"
      ? " At zero noise the inner limit cycle repels in the radial direction."
      : " At zero noise and ω = 0 the inner equilibrium circle repels in the radial direction."
    : "";
  byId("explanation").textContent = `${geometryText} ${diskText}${mesh}${deterministicText} ${reversedText}`;
}

function options() {
  const exactNoiseInput = activeModel === "radial" || BoundaryPresets.getPreset(activeModel);
  return {
    model: activeModel, view,
    entries: activeModel === "custom" ? custom?.entries : ["m11", "m12", "m21", "m22"].map(id => byId(id).value),
    rho: exactNoiseInput ? byId("rho").value : byId("rho").valueAsNumber,
    time: byId("time").valueAsNumber,
    history: byId("history").valueAsNumber,
    mu: byId("mu").value,
    omega: byId("omega").value,
    start: byId("time-start").valueAsNumber,
    end: byId("time-end").valueAsNumber,
    sections: timeResolution.valueAsNumber,
  };
}

function showTimeResolution(input, preset) {
  const evolving = activeModel === "example" || preset?.timeDependent;
  const count = evolving ? input.sections : 2;
  const spacing = (input.end - input.start) / (count - 1);
  const spacingText = Number.isFinite(spacing) && spacing > 0
    ? ` · Δt = ${numberText(spacing)} time units`
    : "";
  const staticLabel = "Constant geometry";
  const text = evolving ? `${count} sections${spacingText}` : `${staticLabel} · 2 endpoints${spacingText}`;
  byId("resolution-details").value = text;
  timeResolution.setAttribute("aria-valuetext", text);
}

function render() {
  const input = options();
  const preset = BoundaryPresets.getPreset(activeModel);
  const radial = activeModel === "radial";
  const sweep = view === "3d";
  const plotted = ["certified", "estimated"].includes(result.status);
  const subtitle = [];
  if (activeModel === "example") {
    subtitle.push(model.selectedOptions[0].text);
    if (!sweep && Number.isFinite(input.time)) subtitle.push(`t = ${numberText(input.time)}`);
  } else if (activeModel === "custom") {
    subtitle.push(custom.name);
  } else if (preset) {
    subtitle.push(preset.name, preset.timeDependent ? "Nonautonomous" : "Autonomous");
    if (!sweep && preset.timeDependent) subtitle.push("t = " + numberText(input.time));
  } else if (radial && plotted) {
    subtitle.push(`μ = ${numberText(result.mu)}`, `ρ = ${numberText(result.rho)}`, `ω = ${numberText(result.omega)}`);
  } else {
    subtitle.push(radial ? "Saddle-node normal form" : "Constant linear drift");
  }
  if (sweep && input.start < input.end) {
    subtitle.push(`${radial && showReversedBoundary() ? "t, s" : "t"} ∈ [${numberText(input.start)}, ${numberText(input.end)}]`);
  }
  byId("subtitle").textContent = subtitle.join(" · ");
  byId("plot-title").textContent = preset ? (byId("catalog-direction").value === "reverse" ? "Inflated repeller" : sweep ? "Nonlinear boundary surfaces" : "Nonlinear boundary sections") : radial ? "Radial trapping geometry" : sweep ? "Attractor through time" : "Attractor section";
  byId("pin").disabled = !plotted;
  byId("unpin").disabled = pinned === null;
  byId("reset-camera").disabled = !plotted;
  reversedToggle.disabled = result.reverse?.status !== "certified";
  if (sweep) showTimeResolution(input, preset);
  byId("plot-frame").setAttribute("aria-busy", String(result.status === "pending"));
  chart.tabIndex = sweep && plotted ? 0 : -1;
  showStatus();
  if (plotted) {
    if (radial) showRadial();
    else if (preset) showNonlinearSection(preset);
    else showLinear();
  } else {
    legend([]);
    facts([]);
    byId("explanation").textContent = result.explanation || "";
    chart.setAttribute("aria-label", result.status === "pending" ? "Computing geometry" : "No geometry available");
  }
  draw();
}

deterministicToggle.addEventListener("input", render);
boundaryLinesToggle.addEventListener("input", draw);

function schedule(delay = 145) {
  clearTimeout(timer);
  if (worker) worker.terminate();
  worker = null;
  const request = ++revision;
  const input = options();
  for (const button of shortcuts) button.setAttribute("aria-pressed", Number(button.dataset.time) === input.time);
  const accept = (data) => {
    if (request !== revision) return;
    if (worker) worker.terminate();
    worker = null;
    result = data;
    render();
  };
  const computeLocally = () => {
    BoundaryViews.solvePlot(input, () => request === revision).then(accept, error => {
      accept({ status: "failed", explanation: "Plot computation failed. " + error.message });
    });
  };
  // Radial barriers finish before the next paint during continuous slider drags.
  if (input.model === "radial") {
    computeLocally();
    return;
  }
  result = { status: "pending" };
  render();
  timer = setTimeout(() => {
    if (location.protocol === "file:" || typeof Worker !== "function") {
      computeLocally();
      return;
    }
    try {
      worker = new Worker("worker.js");
      worker.onmessage = ({ data }) => accept(data);
      worker.onerror = () => {
        if (request !== revision) return;
        worker.terminate();
        worker = null;
        computeLocally();
      };
      worker.postMessage(input);
    } catch {
      if (worker) worker.terminate();
      worker = null;
      computeLocally();
    }
  }, delay);
}

function syncSlider() {
  const value = byId("rho").valueAsNumber;
  if (!(Number.isFinite(value) && value > 0)) {
    slider.setAttribute("aria-valuetext", "Enter a positive noise radius");
    return;
  }
  const log = Math.log10(value);
  if (log < Number(slider.min)) slider.min = Math.max(Math.floor(log), Math.log10(Number.MIN_VALUE));
  if (log > Number(slider.max)) slider.max = Math.min(Math.ceil(log), Math.log10(Number.MAX_VALUE));
  slider.value = log;
  slider.setAttribute("aria-valuetext", byId("rho").value);
}

function hasHistory(modelId) {
  const preset = BoundaryPresets.getPreset(modelId);
  return preset ? BoundaryNonlinear.usesHistory(preset) : modelId !== "radial";
}

function syncControls() {
  const sweep = view === "3d";
  const preset = BoundaryPresets.getPreset(activeModel);
  byId("preset-details").hidden = !preset;
  if (preset) {
    byId("preset-dx1").textContent = `ẋ₁ = ${preset.formulas[0]}`;
    byId("preset-dx2").textContent = `ẋ₂ = ${preset.formulas[1]}`;
    byId("preset-description").textContent = preset.description;
  }
  byId("example-fields").hidden = (activeModel !== "example" && !preset?.timeDependent) || sweep;
  byId("published-times").hidden = activeModel !== "example";
  byId("matrix-fields").hidden = activeModel !== "constant";
  byId("radial-fields").hidden = activeModel !== "radial";
  byId("history-field").hidden = !hasHistory(activeModel);
  byId("compare-controls").hidden = activeModel !== "radial" || sweep;
  byId("interval-fields").hidden = !sweep;
  timeResolution.disabled = activeModel !== "example" && !preset?.timeDependent;
  byId("camera-controls").hidden = !sweep;
  byId("boundary-lines-control").hidden = !sweep;
  byId("plot-frame").dataset.view = view;
  chart.setAttribute("aria-describedby", sweep ? "subtitle camera-help" : "subtitle");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  schedule(0);
});
form.addEventListener("input", (event) => {
  if (event.target === model) return;
  if (event.target === reversedToggle || event.target === byId("catalog-direction")) {
    render();
    return;
  }
  if (event.target === slider) {
    const value = 10 ** slider.valueAsNumber;
    byId("rho").value = Math.min(Number.MAX_VALUE, Number(value.toPrecision(8)));
    slider.setAttribute("aria-valuetext", byId("rho").value);
  } else if (event.target === byId("rho")) {
    syncSlider();
  }
  schedule();
});
function changeModel() {
  if (activeModel === "example" || BoundaryPresets.getPreset(activeModel)?.timeDependent)
    observationByModel[activeModel] = byId("time").value;
  if (hasHistory(activeModel)) historyByModel[activeModel] = byId("history").value;
  rhoByModel[activeModel] = byId("rho").value;
  activeModel = model.value;
  if (activeModel === "example" || BoundaryPresets.getPreset(activeModel)?.timeDependent)
    byId("time").value = observationByModel[activeModel] ?? "0";
  byId("rho").value = rhoByModel[activeModel] ?? "0.1";
  if (hasHistory(activeModel)) byId("history").value = historyByModel[activeModel] ?? "6";
  syncSlider();
  syncControls();
  schedule(0);
}
model.addEventListener("change", changeModel);
document.addEventListener("open-system", (event) => {
  custom = event.detail;
  const option = new Option(custom.name, "custom");
  byId("loaded-group").replaceChildren(option);
  byId("loaded-group").hidden = false;
  model.value = "custom";
  changeModel();
});
for (const button of shortcuts) {
  button.addEventListener("click", () => {
    byId("time").value = button.dataset.time;
    schedule(0);
  });
}
for (const button of document.querySelectorAll("[data-mu]")) {
  button.addEventListener("click", () => {
    byId("mu").value = button.dataset.mu;
    byId("rho").value = button.dataset.rho || "0.2";
    byId("omega").value = "1";
    if (button.hasAttribute("data-reversed")) reversedToggle.checked = true;
    syncSlider();
    schedule(0);
  });
}
byId("pin").addEventListener("click", () => {
  if (activeModel !== "radial" || result.status !== "certified") return;
  pinned = result;
  render();
});
byId("unpin").addEventListener("click", () => {
  pinned = null;
  render();
});

for (const button of document.querySelectorAll("button[data-view]")) {
  button.addEventListener("click", () => {
    if (view === button.dataset.view) return;
    view = button.dataset.view;
    for (const control of document.querySelectorAll("button[data-view]")) {
      control.setAttribute("aria-pressed", String(control === button));
    }
    syncControls();
    schedule(0);
  });
}

function requestDraw() {
  if (frame !== null) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    draw();
  });
}

function rotate(yaw, elevation) {
  camera.yaw = (camera.yaw + yaw) % (2 * Math.PI);
  camera.elevation = Math.max(-1.43, Math.min(1.43, camera.elevation + elevation));
  requestDraw();
}

function resetCamera() {
  camera = { ...DEFAULT_CAMERA };
  requestDraw();
}

chart.addEventListener("pointerdown", (event) => {
  if (!result?.surface || !event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  chart.setPointerCapture(event.pointerId);
});
chart.addEventListener("pointermove", (event) => {
  if (drag?.id !== event.pointerId) return;
  rotate((event.clientX - drag.x) * .012, (event.clientY - drag.y) * .009);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
chart.addEventListener("lostpointercapture", () => { drag = null; });
chart.addEventListener("keydown", (event) => {
  if (!result?.surface) return;
  const keys = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] };
  if (event.key === "Home") resetCamera();
  else if (Object.hasOwn(keys, event.key)) rotate(...keys[event.key]);
  else return;
  event.preventDefault();
});
byId("reset-camera").addEventListener("click", resetCamera);
new ResizeObserver(requestDraw).observe(chart);
syncSlider();
syncControls();
schedule(0);
