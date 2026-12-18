"use strict";

// The same engine and view solver also run when the HTML file is opened directly.
importScripts("engine.js", "presets.js", "fronts.js", "nonlinear.js", "views.js");
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await BoundaryViews.solvePlot(data));
  } catch (error) {
    self.postMessage({ status: "failed", explanation: "Plot computation failed. " + error.message });
  }
};
