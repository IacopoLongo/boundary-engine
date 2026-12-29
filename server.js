"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { validateSystem } = require("./formulas.js");

const HOST = "127.0.0.1";
const limit = 4096;
const storedLimit = 8192;
const folderPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/README.md", ["README.md", "text/plain; charset=utf-8"]],
  ["/shared-systems.json", ["shared-systems.json", "application/json; charset=utf-8"]],
  ["/build/main2.1/main2.1.pdf", ["../build/main2.1/main2.1.pdf", "application/pdf"]],
  ...["app", "engine", "formulas", "equations", "library", "shared-systems", "presets", "fronts", "nonlinear", "views", "plot3d", "worker"].map(name =>
    [`/${name}.js`, [`${name}.js`, "text/javascript; charset=utf-8"]]),
]);

function respond(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(type.startsWith("application/json") && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
}

async function libraryReady(directory, create) {
  try {
    if (create) await fs.mkdir(directory, { recursive: true });
    const info = await fs.lstat(directory);
    if (!info.isDirectory()) throw new Error("The system library must be a regular directory.");
    return true;
  } catch (error) {
    if (error.code === "ENOENT" && !create) return false;
    throw error;
  }
}

async function readDefinitions(directory) {
  if (!await libraryReady(directory, false)) return [];
  const definitions = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || !folderPattern.test(entry.name)) continue;
    try {
      const file = await fs.open(path.join(directory, entry.name, "definition.json"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size > storedLimit) continue;
        const buffer = Buffer.alloc(storedLimit + 1);
        const { bytesRead } = await file.read(buffer);
        if (bytesRead > storedLimit) continue;
        const saved = JSON.parse(buffer.toString("utf8", 0, bytesRead));
        if (!saved || saved.version !== 1 || typeof saved.createdAt !== "string") continue;
        const { name, dx1, dx2 } = validateSystem(saved);
        definitions.push({ id: entry.name, name, dx1, dx2, createdAt: saved.createdAt });
      } finally {
        await file.close();
      }
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError)
          && !["ENOENT", "ELOOP", "ENOTDIR"].includes(error.code)) throw error;
    }
  }
  return definitions.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

async function saveDefinition(directory, input) {
  const { name, dx1, dx2 } = validateSystem(input);
  await libraryReady(directory, true);
  const id = randomUUID();
  const folder = path.join(directory, id);
  const temporary = path.join(folder, ".definition.tmp");
  const definition = { name, dx1, dx2, createdAt: new Date().toISOString() };
  await fs.mkdir(folder);
  try {
    await fs.writeFile(temporary, JSON.stringify({ version: 1, ...definition }, null, 2) + "\n", { flag: "wx" });
    await fs.rename(temporary, path.join(folder, "definition.json"));
  } catch (error) {
    await fs.unlink(temporary).catch(() => {});
    await fs.rmdir(folder).catch(() => {});
    throw error;
  }
  return { id, ...definition };
}

async function handle(req, res, directory) {
  const authority = `${HOST}:${req.socket.localPort}`;
  if (req.headers.host !== authority) {
    respond(res, 403, { error: "Use the loopback address printed by the server." });
    return;
  }
  if (req.url === "/api/systems" && req.method === "GET") {
    respond(res, 200, await readDefinitions(directory));
    return;
  }
  if (req.url === "/api/systems" && req.method === "POST") {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${authority}`) {
      respond(res, 403, { error: "Save from the local Boundary Engine page." });
      return;
    }
    if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
      respond(res, 415, { error: "Send a JSON system definition." });
      return;
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      length += chunk.length;
      if (length > limit) {
        res.setHeader("Connection", "close");
        respond(res, 413, { error: "The system definition is too large." });
        return;
      }
      chunks.push(chunk);
    }
    try {
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      respond(res, 201, await saveDefinition(directory, input));
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error;
      respond(res, 400, { error: error.message });
    }
    return;
  }
  const asset = req.method === "GET" && assets.get(req.url);
  if (!asset) {
    respond(res, 404, { error: "Page unavailable." });
    return;
  }
  try {
    respond(res, 200, await fs.readFile(path.join(__dirname, asset[0])), asset[1]);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    respond(res, 404, { error: "File unavailable." });
  }
}

function createServer(directory = path.join(__dirname, "systems")) {
  return http.createServer({ requestTimeout: 10000 }, (req, res) => {
    handle(req, res, directory).catch(error => {
      console.error(error.message);
      if (!res.headersSent) respond(res, 500, { error: "The local server could not access the requested file." });
      else res.end();
    });
  });
}

if (require.main === module) {
  const port = Number(process.argv[2] ?? "8780");
  if (!(Number.isInteger(port) && port > 0 && port <= 65535)) {
    console.error("Choose a port from 1 to 65535.");
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.once("error", error => {
      console.error(error.message);
      process.exitCode = 1;
    });
    server.listen(port, HOST, () => console.log(`Boundary Engine is available at http://${HOST}:${port}/`));
  }
}

module.exports = { createServer, HOST };
