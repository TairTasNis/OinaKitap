import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, "src");
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const server = http.createServer((req, res) => {
  const rawPath = (req.url || "/").split("?")[0];
  const rel = rawPath === "/" ? "index.html" : rawPath.replace(/^\/+/, "");
  const safePath = path.normalize(path.join(SRC_ROOT, rel));

  if (safePath.startsWith(SRC_ROOT) && fs.existsSync(safePath) && !fs.statSync(safePath).isDirectory()) {
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(safePath).pipe(res);
    return;
  }

  // Multi-route URL fallback (/room/WQZD, /play, /solo/chemistry, /editor -> index.html)
  const hasFileExt = /\.[a-z0-9]+$/i.test(rawPath);
  if (!hasFileExt) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(SRC_ROOT, "index.html")).pipe(res);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`OinaKitap web server running at http://localhost:${PORT}`);
});
