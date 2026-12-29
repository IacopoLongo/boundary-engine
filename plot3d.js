"use strict";

const DEFAULT_CAMERA = Object.freeze({ yaw: -0.67, elevation: 0.41, roll: -Math.PI / 2 + 0.17 });

function boundaryColor(colors, layer) {
  return layer < 0 ? colors.reverse : layer === 0 ? colors.forward : colors.secondary;
}

function drawZeroNoise(ctx, result, section, direction, project, markerRadius) {
  let references;
  if (result.nonlinear) {
    references = BoundaryViews.catalogLayers(section, direction).map(({ group }) => group.reference);
  } else {
    references = [[[0, 0]]];
    if (result.deterministicOuter != null) references.push(BoundaryFronts.circle(result.deterministicOuter));
    if (result.repeller) references.push(BoundaryFronts.circle(result.repeller.radius));
  }
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = "#342c40";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  for (const reference of references) {
    ctx.beginPath();
    const [x, y] = project(reference[0]);
    if (reference.length === 1) {
      ctx.arc(x, y, markerRadius, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.moveTo(x, y);
      for (let i = 1; i < reference.length; i++) {
        const [px, py] = project(reference[i]);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSurface(ctx, width, height, result, camera, numberText, options) {
  const { showReversed, direction, showDeterministic, showLines, showGrid, colors, opacityFor, zoom } = options;
  const { slices, start, end, reversedRings, spans } = result.surface;
  const forwardLayers = slices[0].rings.length;
  const fitScale = Math.min(width * 0.23, height * 0.25);
  const scale = fitScale * zoom;
  const halfTime = Math.min(2.25, width / (2 * fitScale) - 1.05);
  const cr = Math.cos(camera.roll);
  const sr = Math.sin(camera.roll);
  const cy = Math.cos(camera.yaw);
  const sy = Math.sin(camera.yaw);
  const ce = Math.cos(camera.elevation);
  const se = Math.sin(camera.elevation);

  function project(x, y, z) {
    const horizontal = cy * x - sy * y;
    const distance = sy * x + cy * y;
    const vertical = ce * z - se * distance;
    return [
      width / 2 + scale * (cr * horizontal - sr * vertical),
      height / 2 - scale * (sr * horizontal + cr * vertical),
      ce * distance + se * z,
    ];
  }

  function path(points, close = false) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    if (close) ctx.closePath();
  }

  function line(a, b) {
    path([project(...a), project(...b)]);
    ctx.stroke();
  }

  function label(name, point, offsetX = 0, offsetY = 0) {
    const [x, y] = project(...point);
    ctx.strokeStyle = "#fbfdfb";
    ctx.lineWidth = 3;
    ctx.strokeText(name, x + offsetX, y + offsetY);
    ctx.fillText(name, x + offsetX, y + offsetY);
  }

  const planes = [-halfTime, 0, halfTime];
  ctx.strokeStyle = "#dbe6de";
  ctx.lineWidth = 1;
  if (showGrid) {
    for (const z of planes) {
      path([project(-1, -1, z), project(1, -1, z), project(1, 1, z), project(-1, 1, z)], true);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#91a89b";
  line([0, 0, -halfTime], [0, 0, halfTime * 1.08]);
  line([-1.06, 0, -halfTime], [1.13, 0, -halfTime]);
  line([0, -1.06, -halfTime], [0, 1.13, -halfTime]);

  const z = slices.map(slice => halfTime * (2 * (slice.time - start) / (end - start) - 1));
  const at = ([x, y], k) => project(x / result.radius, y / result.radius, z[k]);
  const panels = [];
  const sectionStride = Math.max(1, Math.ceil((slices.length - 1) / 10));
  const visible = layer => layer < 0 ? direction !== "forward" : direction !== "reverse";

  function addStrip(earlier, later, k, layer, component) {
    const opacity = opacityFor(component);
    if (opacity === 0 && !showLines) return;
    const before = earlier.map(pt => at(pt, k - 1));
    const after = later.map(pt => at(pt, k));
    for (let j = 0; j < after.length; j++) {
      const next = (j + 1) % after.length;
      const vertices = [before[j], before[next], after[next], after[j]];
      const depth = vertices.reduce((sum, vertex) => sum + vertex[2], 0);
      panels.push({ vertices, depth, layer, k, longitude: j % 8 === 0, opacity });
    }
  }

  for (let k = 1; k < slices.length; k++) {
    if (spans) {
      for (const { earlier, later, layer, component } of spans[k - 1].strips) {
        if (visible(layer)) addStrip(earlier, later, k, layer, component);
      }
    } else {
      for (let i = 0; i < forwardLayers; i++) addStrip(slices[k - 1].rings[i], slices[k].rings[i], k, 0, `forward-${i}`);
      if (showReversed) reversedRings.forEach((ring, i) => addStrip(ring, ring, k, -1, `reverse-${i}`));
    }
  }
  panels.sort((a, b) => a.depth - b.depth);
  const palettes = new Map([-1, 0, 1].map(layer => {
    const color = boundaryColor(colors, layer);
    const rgb = [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16));
    return [layer, { rgb, stroke: color + "ce" }];
  }));
  ctx.lineWidth = 0.85;
  for (const { vertices, layer, k, longitude, opacity } of panels) {
    const { rgb, stroke } = palettes.get(Math.sign(layer));
    if (opacity > 0) {
      const [a, b, , d] = vertices;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = (b[2] - a[2]) * scale;
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = (d[2] - a[2]) * scale;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const length = Math.hypot(nx, ny, nz) || 1;
      const shade = 0.68 + 0.35 * Math.abs((0.3 * nx - 0.5 * ny + 0.8 * nz) / length);
      const shaded = rgb.map(value => Math.min(255, Math.round(value * shade)));
      ctx.fillStyle = `rgba(${shaded.join(",")},${opacity})`;
      path(vertices, true);
      ctx.fill();
    }
    if (showLines) {
      ctx.strokeStyle = stroke;
      if (k === slices.length - 1 || k % sectionStride === 0) {
        path([vertices[2], vertices[3]]);
        ctx.stroke();
      }
      if (k === 1) {
        path([vertices[0], vertices[1]]);
        ctx.stroke();
      }
      if (longitude) {
        path([vertices[0], vertices[3]]);
        ctx.stroke();
      }
    }

  }
  // Keep the measured contours visible at breaks in the interpolation.
  if (showLines && spans) {
    for (const [k, slice] of slices.entries()) {
      for (const { group, layer } of BoundaryViews.catalogLayers(slice, direction)) {
        if (!spans[k - 1]?.gaps.includes(layer) && !spans[k]?.gaps.includes(layer)) continue;
        ctx.strokeStyle = boundaryColor(colors, layer);
        for (const ring of group.rings) {
          path(ring.map(pt => at(pt, k)), true);
          ctx.stroke();
        }
      }
    }
  }
  if (showDeterministic) {
    for (const [k, slice] of slices.entries()) {
      drawZeroNoise(ctx, result, slice, direction, pt => at(pt, k), 2.2);
    }
  }

  ctx.fillStyle = "#263e36";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const x = [1.18, 0, -halfTime];
  const y = [0, 1.18, -halfTime];
  label("x₁", x, 9, 2);
  label("x₂", y, -9, 2);
  label(showReversed && !result.nonlinear ? "t / s" : "t", [0, 0, halfTime * 1.08], 8, -9);
  const times = [start, start + (end - start) / 2, end];
  planes.forEach((z, i) => {
    const [px, py] = project(0, 0, z);
    ctx.strokeStyle = "#526e61";
    ctx.lineWidth = 1;
    path([[px - 3 * cr, py + 3 * sr], [px + 3 * cr, py - 3 * sr]]);
    ctx.stroke();
    label(numberText(times[i], 4), [0, 0, z], 14 * cr, -14 * sr);
  });
  ctx.textAlign = "left";
  ctx.fillText(`Spatial scale ±${numberText(result.radius, 4)}`, 12, height - 14);
}
