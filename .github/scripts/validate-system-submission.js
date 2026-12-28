"use strict";

const { createHash } = require("node:crypto");
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const { check, parseLibrary, readSubmission } = require("../../shared-systems.js");

function output(name, value) {
  appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

const issue = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).issue;
const libraryPath = "shared-systems.json";
const data = JSON.parse(readFileSync(libraryPath, "utf8"));
const systems = parseLibrary(data);
let result;
try {
  result = check(readSubmission(issue), systems);
} catch {
  result = { status: "invalid" };
}
output("status", result.status);
console.log("Shared system submission:", result.status);

if (result.status === "eligible") {
  const branch = "shared-system-" + createHash("sha256").update(result.key).digest("hex");
  data.push({ issue: issue.number, ...result.system });
  writeFileSync(libraryPath, JSON.stringify(data, null, 2) + "\n");
  output("branch", branch);
}
