const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const PUBLIC_DIR = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

function ensureDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ records: [], goal: "800" }, null, 2));
  }
}

function readDb() {
  ensureDb();
  try {
    const db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    return {
      records: Array.isArray(db.records) ? db.records : [],
      goal: db.goal || "800",
    };
  } catch {
    return { records: [], goal: "800" };
  }
}

function writeDb(db) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function send(res, status, data) {
  res.writeHead(status, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(data === null ? "" : JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function isRecord(value) {
  return (
    value &&
    typeof value.id === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    /^\d{2}:\d{2}$/.test(value.time) &&
    Number.isFinite(value.amount) &&
    value.amount > 0 &&
    typeof value.note === "string"
  );
}

async function handleApi(req, res, url) {
  if (req.method === "OPTIONS") {
    return send(res, 204, null);
  }

  if (req.method === "GET" && url.pathname === "/api/state") {
    return send(res, 200, readDb());
  }

  if (req.method === "POST" && url.pathname === "/api/records") {
    const record = await readBody(req);
    if (!isRecord(record)) {
      return send(res, 400, { error: "Invalid record" });
    }

    const db = readDb();
    db.records = db.records.filter((item) => item.id !== record.id);
    db.records.push(record);
    writeDb(db);
    return send(res, 201, record);
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/records/")) {
    const id = decodeURIComponent(url.pathname.replace("/api/records/", ""));
    const db = readDb();
    db.records = db.records.filter((record) => record.id !== id);
    writeDb(db);
    return send(res, 204, null);
  }

  if (req.method === "PUT" && url.pathname.startsWith("/api/records/")) {
    const id = decodeURIComponent(url.pathname.replace("/api/records/", ""));
    const record = await readBody(req);

    if (!isRecord(record) || record.id !== id) {
      return send(res, 400, { error: "Invalid record" });
    }

    const db = readDb();
    db.records = db.records.filter((item) => item.id !== id);
    db.records.push(record);
    writeDb(db);
    return send(res, 200, record);
  }

  if (req.method === "PUT" && url.pathname === "/api/goal") {
    const body = await readBody(req);
    const goal = String(Number(body.goal || 0));
    const db = readDb();
    db.goal = goal;
    writeDb(db);
    return send(res, 200, { goal });
  }

  return send(res, 404, { error: "Not found" });
}

function serveStatic(req, res, url) {
  const requestPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestPath));

  if (!filePath.startsWith(PUBLIC_DIR) || filePath === __filename) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      return res.end("Not found");
    }

    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch {
    send(res, 500, { error: "Server error" });
  }
});

function localUrls() {
  const urls = [`http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`];

  if (HOST === "0.0.0.0") {
    Object.values(os.networkInterfaces())
      .flat()
      .filter((net) => net && net.family === "IPv4" && !net.internal)
      .forEach((net) => urls.push(`http://${net.address}:${PORT}`));
  }

  return urls;
}

server.listen(PORT, HOST, () => {
  console.log("분유 기록 앱이 실행 중입니다.");
  console.log("컴퓨터:", `http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  localUrls()
    .filter((url) => !url.includes("localhost"))
    .forEach((url) => console.log("핸드폰:", url));
});
