"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { setTimeout: pause } = require("node:timers/promises");

const chromePath = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const launchServer = `
  const { createServer, HOST } = require("./server.js");
  const server = createServer(process.argv[1]);
  server.listen(Number(process.argv[2]), HOST, () => {
    console.log("http://" + HOST + ":" + server.address().port);
  });
`;

async function until(check, description, milliseconds = 12000) {
  const end = Date.now() + milliseconds;
  while (Date.now() < end) {
    if (await check()) return;
    await pause(35);
  }
  throw new Error(description + " timed out.");
}

async function startServer(directory, port) {
  const child = spawn(process.execPath, ["-e", launchServer, directory, String(port)], {
    cwd: __dirname, stdio: ["ignore", "pipe", "inherit"],
  });
  let address = "";
  child.stdout.setEncoding("utf8").on("data", data => { address += data; });
  try {
    await until(() => address.includes("\n") || child.exitCode !== null, "Server startup");
    assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\n$/);
    return { origin: address.trim(), process: child };
  } catch (error) {
    await stop(child);
    throw error;
  }
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

function chromeConnection(process) {
  const pending = new Map();
  let buffer = "";
  let id = 0;
  process.stdio[4].setEncoding("utf8").on("data", data => {
    buffer += data;
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const request = pending.get(message.id);
      if (request) {
        clearTimeout(request.timer);
        pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      }
    }
  });
  const disconnected = error => {
    for (const { timer, reject } of pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    pending.clear();
  };
  process.once("error", disconnected);
  process.once("exit", () => disconnected(new Error("Chrome exited during the browser check.")));
  process.stdio[3].on("error", disconnected);
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const next = ++id;
    const timer = setTimeout(() => {
      pending.delete(next);
      reject(new Error(method + " timed out."));
    }, 12000);
    pending.set(next, { resolve, reject, timer });
    process.stdio[3].write(JSON.stringify({ id: next, method, params, sessionId }) + "\0");
  });
}

async function openPage(chrome) {
  const send = chromeConnection(chrome);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  async function evaluate(expression) {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, returnByValue: true });
    assert.ok(!exceptionDetails, result.description);
    return result.value;
  }
  const element = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => evaluate(element(selector) + ".click()");
  const text = selector => evaluate(element(selector) + ".textContent");
  const input = (selector, value, event = "input") => evaluate(
    `(() => {const e = ${element(selector)}; e.value = ${JSON.stringify(value)};
      e.dispatchEvent(new Event(${JSON.stringify(event)}, {bubbles:true}));})()`,
  );
  const status = kind => until(() => evaluate(`${element("#status")}?.dataset.kind === "${kind}"`), "Plot status " + kind);
  const visible = selector => evaluate(`Boolean(${element(selector)}?.getClientRects().length)`);
  const navigation = async url => {
    await call("Page.navigate", { url });
    await until(() => evaluate(`document.URL === ${JSON.stringify(url)} && document.readyState === "complete"`), "Page load");
  };
  return { call, evaluate, click, input, text, status, visible, navigation };
}

async function verifyLiveView(page) {
  const { call, evaluate, click, input, text, status, visible } = page;
  await status("certified");
  assert.equal(await evaluate("document.querySelector('.view-toggle [aria-pressed=true]').dataset.view"), "3d");
  assert.equal(await evaluate("result.surface.slices.length"), 59);
  assert.equal(await evaluate("document.getElementById('integration-panel').open"), false);
  assert.equal(await evaluate("document.getElementById('graphics-panel').open"), false);
  assert.equal(await visible("#equation-panel"), false);
  const plotBounds = await evaluate("chart.getBoundingClientRect().toJSON()");
  await click("#toggle-equations");
  assert.equal(await visible("#equation-panel"), true);
  assert.equal(await evaluate("document.getElementById('toggle-equations').getAttribute('aria-expanded')"), "true");
  assert.deepEqual(await evaluate("chart.getBoundingClientRect().toJSON()"), plotBounds);
  const equationBounds = () => evaluate("document.getElementById('equation-panel').getBoundingClientRect().toJSON()");
  const initialBox = await equationBounds();
  assert.equal(await evaluate(`(() => {
    const panel = document.getElementById("equation-panel");
    const plot = chart.getBoundingClientRect();
    const overlay = panel.getBoundingClientRect();
    const firstLine = document.getElementById("preset-dx1").getBoundingClientRect();
    const close = document.getElementById("close-equations").getBoundingClientRect();
    return panel.parentElement.id === "plot-frame"
      && getComputedStyle(panel).backgroundColor === "rgba(255, 255, 255, 0.25)"
      && overlay.left > plot.left && overlay.left - plot.left < 20 && overlay.right < plot.right
      && overlay.top > plot.top && overlay.top - plot.top < 20 && overlay.bottom < plot.bottom
      && firstLine.top - overlay.top < 10 && firstLine.top < close.bottom && firstLine.right < close.left;
  })()`), true);
  assert.match(await text(".masthead math"), /𝐱′∈/);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll(".masthead math mo"))
    .filter(op => ["(", ")"].includes(op.textContent) && op.getAttribute("stretchy") === "false").length`), 4);
  assert.match(await text("#preset-dx1"), /^𝐱′=/);
  assert.equal(await evaluate("document.getElementById('preset-dx2').scrollWidth <= document.getElementById('preset-dx2').clientWidth"), true);
  const originalCamera = await evaluate("[camera.yaw, camera.elevation, revision]");
  const [dragX, dragY] = await evaluate(`(() => {
    const line = document.getElementById("preset-dx1").getBoundingClientRect();
    return [line.x + 25, line.y + line.height / 2];
  })()`);
  assert.equal(await evaluate(`document.elementFromPoint(${dragX}, ${dragY})?.closest("#preset-dx1")?.id`), "preset-dx1");
  await call("Input.dispatchMouseEvent", { type: "mousePressed", x: dragX, y: dragY, button: "left", buttons: 1, clickCount: 1 });
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: dragX + 80, y: dragY + 45, button: "left", buttons: 1 });
  await until(() => equationBounds().then(box => box.top - initialBox.top >= 40), "Dragging the equation box");
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: dragX + 80, y: dragY + 45, button: "left" });
  const movedBox = await equationBounds();
  assert.ok(movedBox.left - initialBox.left >= 70, `Horizontal drag changed x from ${initialBox.left} to ${movedBox.left}`);
  assert.deepEqual(await evaluate("[camera.yaw, camera.elevation, revision]"), originalCamera);
  assert.equal(await evaluate("document.activeElement.id"), "equation-panel");
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 });
  assert.equal((await equationBounds()).top, movedBox.top - 16);
  const [closeX, closeY] = await evaluate(`(() => {
    const button = document.getElementById("close-equations").getBoundingClientRect();
    return [button.x + button.width / 2, button.y + button.height / 2];
  })()`);
  await call("Input.dispatchMouseEvent", { type: "mousePressed", x: closeX, y: closeY, button: "left", buttons: 1, clickCount: 1 });
  assert.equal(await evaluate("equationDrag"), null);
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: closeX, y: closeY, button: "left", clickCount: 1 });
  assert.equal(await visible("#equation-panel"), false);
  assert.equal(await evaluate("document.activeElement.id"), "toggle-equations");
  assert.equal(await evaluate("document.getElementById('toggle-equations').getAttribute('aria-expanded')"), "false");
  await click("#toggle-equations");
  assert.deepEqual(await equationBounds(), initialBox);
  assert.equal(await evaluate(`(() => {
    const line = document.getElementById("preset-dx1");
    line.focus({ preventScroll: true });
    line.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return document.activeElement.id === "toggle-equations";
  })()`), true);
  assert.equal(await visible("#equation-panel"), false);
  console.log("PASS equation box drags from its content, moves by keyboard, closes with ×, and reopens at the upper-left");
  const image = () => evaluate("chart.toDataURL()");
  const initialImage = await image();
  const initialRevision = await evaluate("revision");
  await click("#integration-panel summary");
  assert.equal(await visible("#interval-fields"), true);
  assert.equal(await visible("#diagnostics"), true);
  assert.equal(await visible("#example-fields"), false);
  await click("#integration-panel summary");
  assert.equal(await evaluate("document.getElementById('integration-panel').open"), false);
  await click("#integration-panel summary");
  await click("#graphics-panel summary");
  assert.equal(await visible("#opacity-forward-0"), true);
  assert.equal(await visible("#secondary-color"), false);
  assert.equal(await visible("#reverse-color"), false);
  assert.equal(await evaluate("document.querySelectorAll('#preset-dx2 mtd').length"), 4);
  assert.match(await text("#preset-dx2"), /arctan.*cos/);
  assert.equal(await evaluate("document.querySelectorAll('.plot-overlays input').length"), 2);
  assert.equal((await text('label:has(#show-deterministic)')).trim(), "Show deterministic sets");
  await input("#forward-color", "#7d2c93");
  assert.notEqual(await image(), initialImage);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#legend i')).borderTopColor"), "rgb(125, 44, 147)");
  const recolored = await image();
  await input("#opacity-forward-0", "65");
  assert.equal(await text("#opacity-forward-0-value"), "65%");
  assert.notEqual(await image(), recolored);
  const withGrid = await image();
  await click("#show-grid");
  assert.notEqual(await image(), withGrid);
  await click("#reset-graphics");
  assert.equal(await image(), initialImage);
  await click("#graphics-panel summary");
  await click("#zoom-in");
  assert.equal(await text("#zoom-level"), "125%");
  await until(async () => await image() !== initialImage, "Redraw zoomed 3D plot");
  await click("#zoom-out");
  assert.equal(await text("#zoom-level"), "100%");
  await until(async () => await image() === initialImage, "Restore 3D zoom");
  assert.equal(await evaluate("revision"), initialRevision);
  assert.match(await text("#subtitle"), /^Time-varying linear system/);
  assert.equal(await text("#manuscript-link"), "Read the research paper");
  await click('button[data-view="2d"]');
  await status("certified");
  const initialSection = await image();
  await click("#zoom-out");
  assert.equal(await text("#zoom-level"), "80%");
  await until(async () => await image() !== initialSection, "Redraw zoomed 2D section");
  await click("#reset-zoom");
  await until(async () => await image() === initialSection, "Restore 2D zoom");
  console.log("PASS collapsible panels, live colors and opacity, graphics reset and 2D/3D zoom without integration");
  assert.match(await text("#subtitle"), /t = 20$/);
  for (const time of [-20, 0, 20]) {
    await click(`[data-time="${time}"]`);
    await status("certified");
    assert.ok((await text("#subtitle")).endsWith("t = " + time));
  }
  await input("#time", "");
  assert.equal(await evaluate("result.status"), "pending");
  assert.equal(await evaluate("Boolean(result.points)"), false);
  await status("invalid");
  await input("#time", "7.5");
  await status("certified");
  assert.match(await text("#subtitle"), /t = 7\.5$/);
  await input("#rho", "0.37");
  await status("certified");
  assert.ok(Math.abs(await evaluate("10 ** document.getElementById('rho-slider').valueAsNumber") - .37) < 1e-14);
  assert.equal(await evaluate("document.getElementById('rho-slider').getAttribute('aria-valuetext')"), "0.37");
  await evaluate("document.getElementById('rho-slider').focus()");
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await status("certified");
  assert.ok(await evaluate("document.getElementById('rho').valueAsNumber > .37"), "keyboard slider input");
  await input("#rho-slider", Math.log10(.2));
  await status("certified");
  assert.equal(await evaluate("document.getElementById('rho').valueAsNumber"), .2);
  await input("#history", "9");
  await status("certified");
  assert.equal(await evaluate("result.history"), 9);
  await input("#history", "10");
  await input("#rho", "1");
  await click('button[data-view="3d"]');
  await status("certified");
  assert.deepEqual(await evaluate("[result.surface.start, result.surface.end, result.surface.slices.length, result.surface.spacing]"), [-20, 20, 59, 40 / 58]);
  assert.match(await text("#resolution-details"), /59 sections.*Δt = 0\.68966 time units/);
  const defaultStep = await evaluate("result.step");
  const axisLabels = () => evaluate(`(() => {
    const labels = {};
    const pen = document.getElementById("chart").getContext("2d");
    const fillText = pen.fillText;
    pen.fillText = function(label, x, y, ...rest) {
      labels[label] = [x, y];
      fillText.call(this, label, x, y, ...rest);
    };
    try { draw(); } finally { delete pen.fillText; }
    return labels;
  })()`);
  const initialLabels = await axisLabels();
  const [startX, startY] = initialLabels["-20"];
  const [endX, endY] = initialLabels["20"];
  const rise = (startY - endY) / (endX - startX);
  assert.ok(endX - startX > 100 && rise > .08 && rise < .25, "default time axis rises gently left to right");
  const [x1, x2] = [initialLabels["x₁"], initialLabels["x₂"]];
  assert.ok(Math.hypot(x1[0] - x2[0], x1[1] - x2[1]) > 25, "spatial axis labels have separate positions");
  assert.ok(initialLabels.t[0] > endX, "the time axis is labeled at its right end");
  const state = await evaluate(`[revision, camera.yaw, document.getElementById("chart").toDataURL()]`);
  const [x, y] = await evaluate(`(() => {const box = document.getElementById("chart").getBoundingClientRect();
    return [box.x + box.width/2, box.y + box.height/2];})()`);
  await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 47, y: y + 21, buttons: 1 });
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + 47, y: y + 21, button: "left" });
  await until(() => evaluate("camera.yaw").then(angle => angle !== state[1]), "Drag rotation");
  await until(() => evaluate("document.getElementById('chart').toDataURL()").then(pixels => pixels !== state[2]), "Rotated canvas");
  assert.equal(await evaluate("revision"), state[0]);
  const yaw = await evaluate("camera.yaw");
  await evaluate("document.getElementById('chart').focus()");
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await until(() => evaluate("camera.yaw").then(angle => angle !== yaw), "Keyboard rotation");
  await click("#reset-camera");
  assert.equal(await evaluate("camera.yaw"), state[1]);
  assert.equal(await evaluate("revision"), state[0]);
  assert.deepEqual(await axisLabels(), initialLabels);
  assert.equal(await evaluate("document.getElementById('chart').toDataURL()"), state[2]);
  console.log("PASS gently rising left-to-right default time axis, separate axis labels and identical reset projection");

  await input("#time-resolution", "101");
  await until(() => evaluate("worker !== null"), "High-resolution worker");
  await evaluate("globalThis.supersededWorker = worker");
  await evaluate("document.getElementById('time-resolution').focus()");
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
  assert.equal(await evaluate("worker !== supersededWorker"), true);
  await status("certified");
  assert.deepEqual(await evaluate("result.surface.slices.filter((_, i) => i % 4 === 0).map(s => s.time)"), [-20, 0, 20]);
  assert.match(await text("#resolution-details"), /9 sections.*Δt = 5 time units/);
  await input("#time-resolution", "101");
  await status("certified");
  assert.deepEqual(await evaluate("result.surface.slices.filter((_, i) => i % 50 === 0).map(s => s.time)"), [-20, 0, 20]);
  assert.match(await text("#resolution-details"), /101 sections.*Δt = 0\.4 time units/);
  assert.equal(await evaluate("result.step"), defaultStep);

  await input("#model", "radial", "change");
  await status("certified");
  assert.match(await text("#legend"), /Outer barrier surface.*Inner barrier surface/);
  assert.equal(await evaluate("document.querySelector('#secondary-color-control').hidden"), true);
  assert.deepEqual(await evaluate("result.surface.components.map(c => c.layer)"), [0, 0]);
  assert.equal(await evaluate("result.surface.slices.every(s => s.rings.length === 2)"), true);
  assert.equal(await evaluate("document.getElementById('time-resolution').disabled"), true);
  assert.match(await text("#resolution-details"), /Constant geometry.*2 endpoints/);
  await input("#time-start", "30");
  await status("invalid");
  await input("#time-end", "42");
  await status("certified");
  assert.deepEqual(await evaluate("result.surface.slices.map(s => s.time)"), [30, 42]);
  await input("#mu", ".1");
  await status("certified");
  assert.equal(await evaluate("result.surface.slices[0].rings.length"), 1);
  await input("#omega", "-3");
  await status("certified");
  assert.equal(await evaluate("result.omega"), -3);
  await click('button[data-view="2d"]');
  await status("certified");
  assert.match(await text("#legend"), /Current disk/);
  await click("#pin");
  await click('[data-mu="0.6"]');
  await status("certified");
  assert.match(await text("#legend"), /Current annulus.*Pinned disk/);

  await click("[data-reversed]");
  await status("certified");
  assert.match(await text("#legend"), /Reversed-time invariant annulus/);
  assert.match(await text("#diagnostics"), /0\.5538843074.*0\.7669190961/);
  const overlaid = await evaluate("[revision, document.getElementById('chart').toDataURL()]");
  await click("#show-reversed");
  assert.doesNotMatch(await text("#legend"), /Reversed-time invariant annulus/);
  assert.notEqual(await evaluate("document.getElementById('chart').toDataURL()"), overlaid[1]);
  assert.equal(await evaluate("revision"), overlaid[0]);
  await click("#show-reversed");
  await click('button[data-view="3d"]');
  await status("certified");
  assert.equal(await evaluate("result.surface.reversedRings.length"), 2);
  assert.match(await text("#legend"), /Reversed-time invariant annulus/);
  assert.match(await text("#subtitle"), /t, s ∈/);
  const reversedMesh = await evaluate("[revision, document.getElementById('chart').toDataURL()]");
  await click("#show-reversed");
  assert.notEqual(await evaluate("document.getElementById('chart').toDataURL()"), reversedMesh[1]);
  assert.equal(await evaluate("revision"), reversedMesh[0]);
  await click("#show-reversed");
  await input("#rho", ".3");
  await status("certified");
  assert.equal(await evaluate("document.getElementById('show-reversed').disabled"), true);
  assert.doesNotMatch(await text("#legend"), /Reversed-time invariant annulus/);
  assert.match(await text("#explanation"), /inner limit cycle repels.*reversed-annulus test fails/);
  await input("#rho", ".1");
  await input("#omega", "0");
  await status("certified");
  assert.match(await text("#explanation"), /equilibrium circle repels/);
  assert.match(await text("#legend"), /Reversed-time invariant annulus/);
  await click('button[data-view="2d"]');
  await status("certified");
  await input("#model", "constant", "change");
  await status("certified");
  await input("#m11", "0");
  await status("excluded");
  assert.equal(await text("#preset-dx2 mtd"), "0");
  await input("#m11", "-1");
  await status("certified");
  assert.equal(await text("#preset-dx2 mtd"), "−1");
  console.log("PASS live keyboard slider and exact input, time/history/matrix/radial edits, stale-plot handling, 2D pin, 3D surfaces, drag/keyboard rotation without recomputing");
  console.log("PASS 9/59/101 live sections and worker cancellation, constant geometry, and 2D/3D reversed overlay, noise threshold and equilibrium-circle status");
}

async function verifyReversedNoiseDrag(page) {
  const { call, click, evaluate, input, status, text } = page;
  await input("#model", "radial", "change");
  await click("[data-reversed]");
  await status("certified");
  for (const dimension of ["2d", "3d"]) {
    await click(`button[data-view="${dimension}"]`);
    await input("#rho", ".055");
    await status("certified");
    const track = await evaluate(`(() => {
      const slider = document.getElementById("rho-slider");
      const { x, y, width, height } = slider.getBoundingClientRect();
      return { x, y: y + height / 2, width, min: Number(slider.min), max: Number(slider.max) };
    })()`);
    const xAt = rho => track.x + 8 + (track.width - 16) * (Math.log10(rho) - track.min) / (track.max - track.min);
    const move = async rho => {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: xAt(rho), y: track.y, button: "left", buttons: 1 });
      await until(() => evaluate(`Math.abs(Math.log10(document.getElementById("rho").valueAsNumber / ${rho})) < .04`),
        `${dimension} native noise slider update toward ρ=${rho}`);
    };
    const plotState = () => evaluate(`(() => {
      const chart = document.getElementById("chart");
      const pixels = chart.getContext("2d").getImageData(0, 0, chart.width, chart.height).data;
      let blue = false;
      for (let i = 0; i < pixels.length; i += 4) {
        // Transparent antialiased edges can acquire spurious RGB hue on readback.
        if (pixels[i + 3] >= 64 && pixels[i + 2] > pixels[i + 1] + 30 && pixels[i + 2] > pixels[i] + 55) {
          blue = true;
          break;
        }
      }
      return {
        rho: document.getElementById("rho").valueAsNumber, plottedRho: result.rho, status: result.status,
        requested: document.getElementById("show-reversed").checked, reversal: result.reverse?.status,
        blue, inner: result.reverse?.inner,
      };
    })()`);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: xAt(.055), y: track.y, button: "left", clickCount: 1 });
    let previous;
    for (const rho of [.075, .11, .13]) {
      await move(rho);
      const state = await plotState();
      assert.equal(state.status, "certified", `${dimension} certified plot during drag at ρ=${state.rho}`);
      assert.equal(state.reversal, "certified");
      assert.equal(state.plottedRho, state.rho);
      assert.ok(state.requested && state.blue, `${dimension} visible overlay during drag`);
      if (previous !== undefined) assert.ok(state.inner < previous, "inner barrier moves as the noise increases");
      previous = state.inner;
    }
    await move(.3);
    const blocked = await plotState();
    assert.equal(blocked.status, "certified");
    assert.equal(blocked.reversal, "noise");
    assert.ok(blocked.requested && !blocked.blue);
    assert.match(await text("#explanation"), /noise radius exceeds.*barrier/i);
    await move(.09);
    const restored = await plotState();
    assert.equal(restored.plottedRho, restored.rho);
    assert.equal(restored.reversal, "certified");
    assert.ok(restored.requested && restored.blue);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: xAt(.09), y: track.y, button: "left" });
    await evaluate(`(() => {
      const slider = document.getElementById("rho-slider");
      for (const rho of [.3, .11, .38, .08]) {
        slider.value = Math.log10(rho);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
    })()`);
    const latest = await plotState();
    assert.equal(latest.rho, .08);
    assert.equal(latest.plottedRho, latest.rho);
    assert.ok(latest.requested && latest.blue);
  }
  await input("#mu", ".64453125");
  await input("#rho", ".05859375");
  await status("certified");
  assert.equal(await evaluate("result.reverse.status"), "degenerate");
  assert.equal(await evaluate("document.getElementById('show-reversed').checked"), true);
  assert.match(await text("#explanation"), /exact tangency/);
  await input("#rho", ".05");
  await status("certified");
  assert.match(await text("#legend"), /Reversed-time invariant annulus/);
  console.log("PASS certified overlays redraw during native 2D/3D noise drags and return after noise and tangency thresholds");
}

async function verifyPresetCatalog(page) {
  const { click, evaluate, input, status, text, visible } = page;
  await click('button[data-view="2d"]');
  const groups = await evaluate(`["autonomous-presets", "periodic-presets"].map(
    id => Array.from(document.getElementById(id).children, option => [option.value, option.text])
  )`);
  assert.deepEqual(groups.map(group => group.length), [5, 8]);
  for (const [id, name] of groups.flat()) {
    await input("#model", id, "change");
    const analytical = ["stuart-landau", "bautin-transition"].includes(id);
    await status(analytical ? "certified" : "estimated");
    assert.ok(await visible("#catalog-direction"));
    assert.equal(await visible("#history-field"), !analytical);
    assert.equal(await visible("#example-fields"), groups[1].some(([model]) => model === id));
    assert.ok((await text("#subtitle")).includes(name));
    assert.match(await text("#legend"), /Zero-noise reference/);
    assert.ok(await evaluate("result.groups.every(g => g.rings[0].length > 20)"));
  }
  await input("#model", "van-der-pol", "change");
  await status("estimated");
  await click("#graphics-panel summary");
  assert.equal(await visible("#secondary-color"), false);
  assert.equal(await visible("#reverse-color"), false);
  assert.equal(await evaluate("document.querySelector('#preset-dx1 mfrac').namespaceURI"), "http://www.w3.org/1998/Math/MathML");
  const forward = await evaluate("chart.toDataURL()");
  await input("#catalog-direction", "both");
  assert.equal(await visible("#reverse-color"), true);
  assert.notEqual(await evaluate("chart.toDataURL()"), forward);
  assert.match(await text("#legend"), /Reversed boundary/);
  await input("#catalog-direction", "reverse");
  assert.equal(await visible("#secondary-color"), false);
  assert.equal(await visible("#reverse-color"), true);
  await input("#rho-slider", Math.log10(0.13));
  await status("estimated");
  assert.equal(await text("#plot-title"), "Inflated repeller");
  assert.ok(await evaluate("result.reverse.rings.length === 1 && result.rho === 0.13"));
  await input("#model", "duffing", "change");
  await status("unsupported");
  assert.match(await text("#explanation"), /saddle/);
  await input("#catalog-direction", "forward");
  await status("estimated");
  assert.match(await text("#legend"), /left well.*right well/);
  assert.equal(await visible("#secondary-color"), true);
  await click("#graphics-panel summary");
  await input("#model", "lotka-volterra", "change");
  await input("#rho", "1.000000000000000001");
  await status("unsupported");
  await input("#rho", "1");
  await status("estimated");
  await input("#model", "bautin-transition", "change");
  await status("certified");
  await input("#catalog-direction", "both");
  const moving = await evaluate("result.reverse.rings[0][0][0]");
  await input("#time", "4");
  await status("certified");
  assert.ok(await evaluate("result.reverse.rings[0][0][0]") > moving + 0.8);
  await click('button[data-view="3d"]');
  await input("#time-start", "-4");
  await input("#time-end", "4");
  await input("#time-resolution", "9");
  await status("certified");
  assert.equal(await evaluate("result.surface.slices.length"), 9);
  assert.equal(await evaluate("result.surface.spans.every(span => span.gaps.length === 0 && span.strips.length === 5)"), true);
  const meshStats = () => evaluate(`(() => {
    let faces = 0, lines = 0;
    const opacityCounts = {};
    const fill = ctx.fill, stroke = ctx.stroke;
    ctx.fill = function (...args) {
      if (this.fillStyle.startsWith("rgba(")) {
        faces++;
        const opacity = Number(this.fillStyle.split(",").at(-1).slice(0, -1));
        opacityCounts[opacity] = (opacityCounts[opacity] ?? 0) + 1;
      }
      return fill.apply(this, args);
    };
    ctx.stroke = function (...args) {
      if (this.strokeStyle.startsWith("rgba(")) lines++;
      return stroke.apply(this, args);
    };
    try { draw(); } finally { delete ctx.fill; delete ctx.stroke; }
    return { faces, lines, revision, opacityCounts };
  })()`);
  await click("#graphics-panel summary");
  assert.ok(await visible("#show-boundary-lines"));
  const unlined = await meshStats();
  assert.equal(unlined.faces, 8 * 5 * 72);
  assert.equal(unlined.lines, 0);
  const [defaultOpacity] = Object.keys(unlined.opacityCounts);
  assert.equal(Object.keys(unlined.opacityCounts).length, 1);
  assert.ok(Math.abs(Number(defaultOpacity) - 0.335) < 1 / 255);
  const unlinedImage = await evaluate("chart.toDataURL()");
  await click("#show-boundary-lines");
  const lined = await meshStats();
  assert.equal(lined.faces, unlined.faces);
  assert.ok(lined.lines > 0);
  assert.equal(lined.revision, unlined.revision);
  assert.notEqual(await evaluate("chart.toDataURL()"), unlinedImage);
  await click("#show-boundary-lines");
  assert.equal(await evaluate("chart.toDataURL()"), unlinedImage);
  const surfaceSelect = label => evaluate(`"#opacity-" + result.surface.components.find(c => c.label === ${JSON.stringify(label)}).id`);
  const reversedInner = await surfaceSelect("Reversed inner boundary");
  const reversedOuter = await surfaceSelect("Reversed outer boundary");
  assert.equal(await evaluate("document.querySelectorAll('[data-surface-opacity]').length"), 5);
  await input(reversedInner, "0");
  await input(reversedOuter, "80");
  const faded = await meshStats();
  assert.equal(faded.faces, 8 * 4 * 72);
  assert.equal(faded.opacityCounts[defaultOpacity], 8 * 3 * 72);
  const brightness = Object.keys(faded.opacityCounts).find(opacity => Math.abs(Number(opacity) - 0.8) < 1 / 255);
  assert.equal(faded.opacityCounts[brightness], 8 * 72);
  assert.equal(faded.revision, unlined.revision);
  await input("#catalog-direction", "forward");
  assert.equal(await evaluate("document.querySelectorAll('[data-surface-opacity]').length"), 3);
  await input("#catalog-direction", "both");
  assert.equal(await text(reversedInner + "-value"), "0%");
  assert.equal(await text(reversedOuter + "-value"), "80%");
  await click("#reset-graphics");
  assert.equal(await evaluate("chart.toDataURL()"), unlinedImage);
  await click("#graphics-panel summary");
  const overlay = await evaluate("chart.toDataURL()");
  await input("#catalog-direction", "reverse");
  assert.notEqual(await evaluate("chart.toDataURL()"), overlay);
  await input("#rho", "0.3");
  await status("unsupported");
  await input("#rho", "0.1");
  await status("certified");
  await input("#model", "stuart-landau-quasiperiodic", "change");
  await status("estimated");
  assert.equal(await evaluate("result.surface.available"), 9);
  await input("#catalog-direction", "both");
  await input("#model", "van-der-pol-periodic", "change");
  await status("estimated");
  assert.ok(await evaluate("result.surface.slices[0].rings[0][0][0] !== result.surface.slices[4].rings[0][0][0]"));
  assert.match(await text("#legend"), /Reversed boundary/);
  await input("#model", "generalized-van-der-pol-ramp", "change");
  await input("#time-start", "-120");
  await input("#time-end", "160");
  await status("estimated");
  assert.match(await text("#preset-dx2"), /μ.*0\.1/);
  assert.match(await text("#equation-definitions"), /0\.114.*0\.003/);
  assert.deepEqual(await evaluate("result.surface.slices.at(0).groups.map(g => g.label)"),
    ["Large-cycle front", "Small-cycle front"]);
  assert.deepEqual(await evaluate("result.surface.slices.at(-1).groups.map(g => g.label)"), ["Large-cycle front"]);
  assert.ok(await evaluate("result.surface.components.some(s => s.label.startsWith('Small-cycle front'))"));
  assert.ok(await evaluate("result.surface.components.some(s => s.layer === -1)"));
  assert.equal(await evaluate("result.surface.components.filter(s => s.layer === -2).length"), 2);
  assert.match(await text("#legend"), /Reversed origin front.*Reversed cycle front/);
  assert.match(await text("#explanation"), /reversed cycle front is resolved at/);
  assert.match(await text("#legend"), /Large-cycle front.*Small-cycle front/);
  await click('button[data-view="2d"]');
  await status("estimated");
  assert.match(await text("#legend"), /Large-cycle front.*Small-cycle front/);
  await input("#catalog-direction", "reverse");
  assert.equal(await evaluate("BoundaryViews.catalogLayers(result, 'reverse').length"), 2);
  assert.match(await text("#legend"), /Reversed origin front.*Reversed cycle front/);
  await input("#time", "160");
  await status("estimated");
  assert.equal(await evaluate("BoundaryViews.catalogLayers(result, 'reverse').length"), 1);
  assert.match(await text("#explanation"), /No repelling frozen cycle was resolved/);
  assert.equal(await visible("#show-boundary-lines"), false);
  console.log("PASS model equations and dynamic color control availability in 2D and 3D");
  console.log("PASS catalogue presets, nonperiodic time controls, connected forward/reversed 3D surfaces, and boundary lines toggle without recomputation");
}

async function verifySharedSite(page) {
  const { click, evaluate, input, status, text } = page;
  const mount = "/boundary-engine/";
  const assets = new Map();
  for (const name of await fs.readdir(__dirname)) {
    if (name.endsWith(".js") || ["index.html", "style.css", "README.md"].includes(name)) {
      assets.set(mount + name, await fs.readFile(join(__dirname, name)));
    }
  }
  assets.set(mount, assets.get(mount + "index.html"));
  assets.set(mount + "shared-systems.json", JSON.stringify([
    { issue: 42, name: "Published contraction", dx1: "-x1+x2/4", dx2: "-2*x2" },
  ]));
  const requests = new Set();
  const site = createServer((req, res) => {
    requests.add(req.url);
    const body = assets.get(req.url);
    const type = req.url.endsWith(".js") ? "text/javascript" : req.url.endsWith(".css") ? "text/css"
      : req.url.endsWith(".json") ? "application/json" : "text/html";
    res.writeHead(body ? 200 : 404, { "Content-Type": type });
    res.end(body);
  });
  site.listen(0, "127.0.0.1");
  await once(site, "listening");
  try {
    await page.navigation("http://localhost:" + site.address().port + mount);
    await status("certified");
    assert.equal(await evaluate("result.surface.slices.length"), 59);
    await click('button[data-view="2d"]');
    await status("certified");
    await click("#graphics-panel summary");
    const image = () => evaluate("chart.toDataURL()");
    const hasReference = () => evaluate("Boolean(document.querySelector('#legend [data-style=reference]'))");
    async function checkToggle() {
      const currentSolve = await evaluate("revision");
      const shown = await image();
      assert.equal(await hasReference(), true);
      await click("#show-deterministic");
      assert.equal(await hasReference(), false);
      assert.notEqual(await image(), shown);
      await click("#show-deterministic");
      assert.equal(await image(), shown);
      assert.equal(await evaluate("revision"), currentSolve);
    }
    await checkToggle();
    await input("#model", "bautin-transition", "change");
    await status("certified");
    for (const direction of ["forward", "reverse", "both"]) {
      await input("#catalog-direction", direction);
      await checkToggle();
    }
    await click("#show-deterministic");
    await click('button[data-view="3d"]');
    await status("certified");
    assert.equal(await hasReference(), false);
    assert.match(await text("#legend"), /Reversed boundary/);
    await input("#rho", "0.12");
    await status("certified");
    assert.equal(await hasReference(), false);
    await click("#show-deterministic");
    await checkToggle();
    await input("#model", "radial", "change");
    await click("[data-reversed]");
    await status("certified");
    await checkToggle();
    assert.ok(requests.has(mount + "worker.js"));
    assert.equal(await evaluate("document.getElementById('manuscript-link').hostname"), "arxiv.org");
    await click("#systems-tab");
    assert.equal(await evaluate("document.getElementById('save-system').disabled"), true);
    await until(async () => (await text("#shared-list")).includes("Published contraction"), "Load shared library");
    const setDraft = async (dx1, dx2) => {
      await input("#system-name", "Local submission");
      await input("#dx1", dx1);
      await input("#dx2", dx2);
      await click("#check-sharing");
    };
    await setDraft("x2/4-x1", "-2*x2");
    await until(async () => (await text("#sharing-message")).includes("already in the shared library"), "Detect equivalent matrix");
    assert.equal(await evaluate("document.getElementById('submit-system').hidden"), true);
    await setDraft("x1", "-x2");
    assert.match(await text("#sharing-message"), /nonnegative real part/);
    await setDraft("-x1^3", "-x2");
    assert.match(await text("#sharing-message"), /certificate is unavailable/);
    await setDraft("-2*x1+x2", "-x1-2*x2");
    await until(async () => !(await evaluate("document.getElementById('submit-system').hidden")), "Show certified submission link");
    const issue = new URL(await evaluate("document.getElementById('submit-system').href"));
    assert.equal(issue.origin + issue.pathname, "https://github.com/IacopoLongo/boundary-engine/issues/new");
    assert.match(issue.searchParams.get("body"), /-2\*x1\+x2/);
    await input("#dx2", "x2");
    assert.equal(await evaluate("document.getElementById('submit-system').hasAttribute('href')"), false);
    await click('[data-system-id="shared-42"] button');
    await status("certified");
    assert.match(await text("#subtitle"), /Published contraction/);
    assert.ok(!requests.has("/api/systems"));
    console.log("PASS hosted submission checks, exact deduplication, public issue link, and opening a shared plot");
    console.log("PASS static project URL, worker, 2D/3D deterministic visibility, directional overlays, retained selection and local-only library");
  } finally {
    site.close();
    site.closeAllConnections();
  }
}

const drafts = [
  { name: "../Rational contraction", dx1: "-2.*x1+x2/3", dx2: "-x1-2*x2" },
  { name: "Nonlinear spiral", dx1: "-x1^3-x2", dx2: "-x2^3+x1" },
  { name: "Switching coefficient", dx1: "-x1+sin(t)*x2", dx2: "-2*x2" },
  { name: "Marginal rational drift", dx1: "-x1/3+2*x2/7", dx2: "7*x1/9-2*x2/3" },
];

async function verifyLibrary(page, origin, directory) {
  const { click, input, text, evaluate, visible } = page;
  const readAPI = async () => (await fetch(origin + "/api/systems")).json();
  const postAPI = (body, headers = {}) => fetch(origin + "/api/systems", {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  const wild = { name: "Rejected", dx1: "fetch(t)", dx2: "x2" };
  assert.ok(Array.isArray(await (await fetch(origin + "/shared-systems.json")).json()));
  assert.equal((await postAPI(wild)).status, 400);
  assert.equal((await postAPI(drafts[0], { Origin: "https://example.test" })).status, 403);
  assert.equal((await postAPI({ ...drafts[0], dx1: "x".repeat(5000) })).status, 413);
  assert.deepEqual(await readAPI(), []);

  await click("#systems-tab");
  await until(() => visible("#system-editor"), "System editor navigation");
  async function save(draft) {
    await input("#system-name", draft.name);
    await input("#dx1", draft.dx1);
    await input("#dx2", draft.dx2);
    await click("#save-system");
  }
  await save(wild);
  assert.match(await text("#save-message"), /Unexpected token "fetch"/);
  for (const [index, draft] of drafts.entries()) {
    await save(draft);
    await until(() => evaluate("document.querySelectorAll('#system-list li').length").then(length => length === index + 1), "Saved library item");
    assert.match(await text("#save-message"), /^Saved /);
  }

  const saved = await readAPI();
  assert.equal(saved.length, drafts.length);
  assert.deepEqual((await fs.readdir(directory)).sort(), saved.map(definition => definition.id).sort());
  for (const definition of saved) {
    assert.match(definition.id, /^[\da-f-]{36}$/);
    const folder = join(directory, definition.id);
    assert.deepEqual(await fs.readdir(folder), ["definition.json"]);
    const file = JSON.parse(await fs.readFile(join(folder, "definition.json"), "utf8"));
    assert.deepEqual(file, {
      version: 1, ...drafts.find(draft => draft.name === definition.name), createdAt: definition.createdAt,
    });
  }
  return saved;
}

async function openSaved(page, saved, name, status) {
  const id = saved.find(definition => definition.name === name).id;
  await page.click(`[data-system-id="${id}"] button`);
  await page.status(status);
  assert.ok(await page.visible("#plot-screen"));
  assert.match(await page.text("#subtitle"), new RegExp(name.replace(/^\.\.\//, "")));
  await page.click("#systems-tab");
  await until(() => page.visible("#systems-screen"), "Return to system library");
}

async function main() {
  const temporary = await fs.mkdtemp(join(tmpdir(), "boundary-checks-"));
  const library = join(temporary, "systems");
  let server;
  let chrome;
  try {
    server = await startServer(library, 0);
    chrome = spawn(chromePath, [
      "--headless", "--disable-gpu", "--no-first-run", "--window-size=1280,920",
      "--user-data-dir=" + join(temporary, "chrome"), "--remote-debugging-pipe",
    ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    const page = await openPage(chrome);
    const { origin } = server;
    await page.navigation(origin + "/");
    await verifyLiveView(page);
    await verifyReversedNoiseDrag(page);
    await verifyPresetCatalog(page);
    const saved = await verifyLibrary(page, origin, library);
    await openSaved(page, saved, drafts[0].name, "certified");
    await openSaved(page, saved, drafts[1].name, "unsupported");
    await openSaved(page, saved, drafts[2].name, "unsupported");
    await openSaved(page, saved, drafts[3].name, "excluded");

    await page.call("Page.reload");
    await until(() => page.evaluate("document.querySelectorAll('#system-list li').length").then(length => length === drafts.length), "Reloaded library");
    await stop(server.process);
    server = await startServer(library, new URL(origin).port);
    assert.equal(server.origin, origin);
    assert.deepEqual(await (await fetch(origin + "/api/systems")).json(), saved);
    await page.call("Page.reload");
    await until(() => page.evaluate("document.querySelectorAll('#system-list li').length").then(length => length === drafts.length), "Library after server restart");
    await openSaved(page, saved, drafts[0].name, "certified");
    console.log("PASS saved formulas use separate JSON folders, reload after refresh and a new server process, and open with certified, unsupported and exclusion statuses");

    await verifySharedSite(page);
    const direct = pathToFileURL(join(__dirname, "index.html")).href;
    await page.navigation(direct);
    await page.status("certified");
    assert.equal(await page.evaluate("result.surface.slices.length"), 59);
    await page.click('button[data-view="2d"]');
    await page.status("certified");
    await page.input("#model", "duffing-periodic", "change");
    await page.status("estimated");
    assert.match(await page.text("#subtitle"), /Duffing \(periodically forced\)/);
    await page.input("#model", "radial", "change");
    await page.status("certified");
    await page.click('button[data-view="3d"]');
    await page.status("certified");
    assert.match(await page.text("#legend"), /Inner barrier surface/);
    await page.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await until(() => page.evaluate("document.documentElement.scrollWidth === 390"), "Mobile layout");
    await page.click('button[data-view="2d"]');
    await page.input("#model", "example", "change");
    await page.status("certified");
    await page.click("#toggle-equations");
    assert.equal(await page.evaluate("document.getElementById('equation-panel').parentElement.dataset.view"), "2d");
    assert.equal(await page.visible("#preset-dx2"), false);
    assert.equal(await page.visible("#compact-matrix"), true);
    assert.equal(await page.evaluate("document.querySelectorAll('#compact-matrix math').length"), 4);
    assert.equal(await page.evaluate("document.getElementById('compact-matrix').scrollWidth <= document.getElementById('compact-matrix').clientWidth"), true);
    const [dragX, dragY] = await page.evaluate(`(() => {
      const entries = document.getElementById("compact-matrix");
      entries.scrollIntoView({ block: "center" });
      const bounds = entries.getBoundingClientRect();
      return [bounds.x + 25, bounds.y + 10];
    })()`);
    const verticalOffset = () => page.evaluate(`document.getElementById("equation-panel").getBoundingClientRect().top
      - chart.getBoundingClientRect().top`);
    const initialOffset = await verticalOffset();
    await page.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: dragX, y: dragY }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: dragX, y: dragY + 45 }] });
    await page.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok(await verticalOffset() - initialOffset >= 40);
    await page.input("#model", "duffing-periodic", "change");
    await page.status("estimated");
    assert.equal(await verticalOffset(), initialOffset);
    assert.equal(await page.visible("#preset-dx2"), true);
    assert.match(await page.text("#preset-dx2"), /^x2′=/);
    assert.equal(await page.evaluate("document.getElementById('preset-dx2').scrollWidth <= document.getElementById('preset-dx2').clientWidth"), true);
    console.log("PASS touch dragging, position reset on model change, and matrix and Duffing equations fit the mobile box");
    await page.click("#systems-tab");
    await until(() => page.visible("#systems-screen"), "Direct-file library navigation");
    assert.equal(await page.evaluate("document.getElementById('save-system').disabled"), true);
    console.log("PASS direct-file preset entry, 3D radial fallback, mobile layout and local-server launch guidance");
  } finally {
    await stop(chrome);
    await stop(server?.process);
    await fs.rm(temporary, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
