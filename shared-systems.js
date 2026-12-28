(function (exports, formulas, engine) {
  "use strict";

  const submissionTitle = "Boundary Engine system submission";
  const opening = "~~~json\n";
  const closing = "\n~~~";

  function check(input, library = []) {
    const system = formulas.validateSystem(input);
    if (!system.entries) {
      return { status: "unsupported",
        explanation: "Shared submissions currently require a homogeneous constant linear system with rational coefficients. A dissipativity certificate is unavailable for this formula pair." };
    }
    const certificate = engine.linearCertificate("constant", system.entries);
    if (certificate.status !== "certified") return certificate;
    const key = system.entries.join(",");
    const existing = library.find(entry => entry.key === key);
    if (existing) {
      return { status: "duplicate", explanation: `This matrix is already in the shared library as “${existing.name}”.` };
    }
    const { name, dx1, dx2 } = system;
    return {
      status: "eligible", system: { name, dx1: dx1.replace(/\s+/g, " "), dx2: dx2.replace(/\s+/g, " ") }, key,
      explanation: "Certified. The matrix is Hurwitz, and the bounded-noise inclusion has a compact attracting invariant set for every positive noise radius.",
    };
  }

  function parseLibrary(data) {
    if (!Array.isArray(data)) throw new Error("The shared library must contain a list of systems.");
    const entries = [];
    const issues = new Set();
    for (const entry of data) {
      const result = check(entry, entries);
      if (result.status !== "eligible" || !Number.isSafeInteger(entry.issue) || entry.issue < 1 || issues.has(entry.issue)) {
        throw new Error("The shared library contains an invalid or duplicate entry.");
      }
      issues.add(entry.issue);
      entries.push({ ...result.system, id: `shared-${entry.issue}`, key: result.key });
    }
    return entries;
  }

  function submissionURL(system) {
    const url = new URL("https://github.com/IacopoLongo/boundary-engine/issues/new");
    url.searchParams.set("title", submissionTitle);
    url.searchParams.set("body", opening + JSON.stringify(system, null, 2) + closing);
    return url.href;
  }

  function readSubmission(issue) {
    if (issue?.title !== submissionTitle || typeof issue.body !== "string" || issue.body.length > 4096 ||
        !Number.isSafeInteger(issue.number) || issue.number < 1) {
      throw new Error("Open a new issue using Submit on GitHub in the engine.");
    }
    const body = issue.body.replace(/\r\n/g, "\n").trim();
    if (!body.startsWith(opening) || !body.endsWith(closing)) {
      throw new Error("Keep the formula JSON block from the submission form.");
    }
    return JSON.parse(body.slice(opening.length, -closing.length));
  }

  Object.assign(exports, { check, parseLibrary, submissionURL, readSubmission });
})(typeof module === "object" ? module.exports : (globalThis.SharedSystems = {}),
  typeof module === "object" ? require("./formulas.js") : globalThis.SystemFormulas,
  typeof module === "object" ? require("./engine.js") : globalThis.BoundaryEngine);
