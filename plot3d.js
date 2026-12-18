"use strict";

const DEFAULT_CAMERA = Object.freeze({ yaw: -0.67, elevation: 0.41, roll: -Math.PI / 2 + 0.17 });

function catalogLayers(section, direction) {
  const layers = direction === "reverse" ? [] : section.groups.map((group, i) =>
    ({ group, color: i === 0 ? "#136951" : "#985316" }));
  if (direction !== "forward" && section.reverse.rings?.length)
    layers.push({ group: section.reverse, color: "#265bb2" });
  return layers;
}

function drawZeroNoise(ctx, result, section, direction, project, markerRadius) {
  let references;
  if (result.nonlinear) {
    references = catalogLayers(section, direction).map(({ group }) => group.reference);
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

function drawSurface(ctx, width, height, result, camera, numberText, showReversed, direction, showDeterministic) {
  const { slices, start, end, reversedRings } = result.surface;
  const forwardLayers = slices[0].rings.length;
  const scale = Math.min(width * 0.23, height * 0.25);
  const halfTime = Math.min(2.25, width / (2 * scale) - 1.05);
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
  for (const z of planes) {
    path([project(-1, -1, z), project(1, -1, z), project(1, 1, z), project(-1, 1, z)], true);
    ctx.stroke();
  }
  ctx.strokeStyle = "#91a89b";
  line([0, 0, -halfTime], [0, 0, halfTime * 1.08]);
  line([-1.06, 0, -halfTime], [1.13, 0, -halfTime]);
  line([0, -1.06, -halfTime], [0, 1.13, -halfTime]);

  function drawCatalogue() {
    const zAt = t => halfTime * (2 * (t - start) / (end - start) - 1);
    const at = (point, z) => project(point[0] / result.radius, point[1] / result.radius, z);
    for (const slice of slices) {
      const z = zAt(slice.time);
      for (const { group, color } of catalogLayers(slice, direction)) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        for (const ring of group.rings) {
          path(ring.map(pt => at(pt, z)), true);
          ctx.stroke();
          if (!result.surface.evolving && slice === slices[0]) {
            const stride = Math.max(1, Math.floor(ring.length / 16));
            ctx.save();
            ctx.globalAlpha = 0.4;
            for (let j = 0; j < ring.length; j += stride) {
              path([at(ring[j], z), at(ring[j], halfTime)]);
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }
    }
  }

  function drawMesh() {
    const projected = slices.map(({ time, rings }) => {
      const z = halfTime * (2 * (time - start) / (end - start) - 1);
      const displayed = showReversed ? [...rings, ...reversedRings] : rings;
      return displayed.map(ring => ring.map(([x, y]) => project(x / result.radius, y / result.radius, z)));
    });
    const panels = [];
    for (let k = 1; k < projected.length; k++) {
      for (const [layer, ring] of projected[k].entries()) {
        const earlier = projected[k - 1][layer];
        for (let j = 0; j < ring.length; j++) {
          const next = (j + 1) % ring.length;
          const vertices = [earlier[j], earlier[next], ring[next], ring[j]];
          const depth = vertices.reduce((sum, vertex) => sum + vertex[2], 0);
          const ringLine = k === projected.length - 1 || k % 5 === 0;
          panels.push({ vertices, depth, layer, ringLine, first: k === 1, longitude: j % 5 === 0 });
        }
      }
    }
    panels.sort((a, b) => a.depth - b.depth);
    ctx.lineWidth = 0.85;
    for (const { vertices, layer, ringLine, first, longitude } of panels) {
      if (layer >= forwardLayers) {
        ctx.fillStyle = "#487cc82c";
        ctx.strokeStyle = "#265bb2ce";
      } else {
        ctx.fillStyle = layer === 0 ? "#52a88832" : "#c2762f33";
        ctx.strokeStyle = layer === 0 ? "#1369519a" : "#985316af";
      }
      path(vertices, true);
      ctx.fill();
      if (ringLine) {
        path([vertices[2], vertices[3]]);
        ctx.stroke();
      }
      if (first) {
        path([vertices[0], vertices[1]]);
        ctx.stroke();
      }
      if (longitude) {
        path([vertices[0], vertices[3]]);
        ctx.stroke();
      }
    }

  }
  if (result.nonlinear) drawCatalogue();
  else drawMesh();
  if (showDeterministic) {
    for (const slice of slices) {
      const z = halfTime * (2 * (slice.time - start) / (end - start) - 1);
      drawZeroNoise(ctx, result, slice, direction,
        ([x, y]) => project(x / result.radius, y / result.radius, z), 2.2);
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
