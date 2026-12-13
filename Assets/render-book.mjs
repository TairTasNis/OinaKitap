import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 60;
const DURATION_SEC = 5.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION_SEC);

const OUT_PNG_CLOSED = path.join(__dirname, "book.png");
const OUT_PNG_OPEN = path.join(__dirname, "book-open.png");
const OUT_MP4 = path.join(__dirname, "book-opening.mp4");

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Could not find Chrome or Edge executable.");
}

async function main() {
  const inspectDir = process.env.INSPECT_DIR || null;
  const chromePath = findBrowser();
  const htmlUrl = pathToFileURL(path.join(__dirname, "book.html")).href + "?render=1";

  console.log(`Launching headless Chrome: ${chromePath}`);
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: "new",
    args: [
      "--use-gl=angle",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--allow-file-access-from-files",
      `--window-size=${WIDTH},${HEIGHT}`,
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });

    page.on("pageerror", (err) => {
      console.error("Page error:", err);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error("Console error:", msg.text());
    });

    await page.goto(htmlUrl, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.BookApp && window.BookApp.ready));
    await page.evaluate((w, h) => window.BookApp.resize(w, h), WIDTH, HEIGHT);

    // 1. Render static PNG of closed ordinary book
    await page.evaluate(() => {
      window.BookApp.setState(0.0, { cameraPreset: "closed-hero" });
    });
    await page.screenshot({ path: OUT_PNG_CLOSED, type: "png" });
    console.log(`Rendered closed book PNG -> ${OUT_PNG_CLOSED}`);

    // 2. Render static PNG of open book on the middle page (124-125)
    await page.evaluate(() => {
      window.BookApp.setState(1.0, { cameraPreset: "open-hero" });
    });
    await page.screenshot({ path: OUT_PNG_OPEN, type: "png" });
    console.log(`Rendered open middle-page PNG -> ${OUT_PNG_OPEN}`);

    // 3. Render 60fps MP4 animation of opening the book to the middle page
    console.log(`Rendering ${TOTAL_FRAMES} frames (${DURATION_SEC}s @ ${FPS}fps) -> ${OUT_MP4}`);
    const ffmpegArgs = [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "png",
      "-framerate", String(FPS),
      "-i", "-",
      "-c:v", "libx264",
      "-preset", "slow",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      OUT_MP4,
    ];

    const ffmpeg = spawn("ffmpeg", ffmpegArgs, {
      stdio: ["pipe", "ignore", "pipe"],
    });

    let ffStderr = "";
    ffmpeg.stderr.on("data", (chunk) => {
      ffStderr += chunk.toString();
    });

    const inspectFrames = new Set([0, 65, 130, 195, 245, TOTAL_FRAMES - 1]);
    if (inspectDir) {
      fs.mkdirSync(inspectDir, { recursive: true });
    }

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / (TOTAL_FRAMES - 1);
      await page.evaluate((progress) => {
        window.BookApp.setState(progress, { cameraPreset: "auto" });
      }, t);

      const pngBuf = await page.screenshot({ type: "png" });

      if (inspectDir && inspectFrames.has(f)) {
        fs.writeFileSync(path.join(inspectDir, `frame_${String(f).padStart(3, "0")}.png`), pngBuf);
      }

      const ok = ffmpeg.stdin.write(pngBuf);
      if (!ok) {
        await once(ffmpeg.stdin, "drain");
      }

      if ((f + 1) % 60 === 0 || f === TOTAL_FRAMES - 1) {
        console.log(`  Encoded frame ${f + 1}/${TOTAL_FRAMES}`);
      }
    }

    ffmpeg.stdin.end();
    const [exitCode] = await once(ffmpeg, "close");
    if (exitCode !== 0) {
      throw new Error(`ffmpeg exited with code ${exitCode}:\n${ffStderr}`);
    }
    console.log(`Rendered opening animation video -> ${OUT_MP4}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
