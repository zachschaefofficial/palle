import express from "express";
import cors from "cors";
import {ver} from "./version.js";
//torrin
import { CheerioCrawler, ConcurrencySystem, MemoryStorageBackend } from "crawlee";
import { classifyCamp } from "./classify.js";
import { seedUrls, extractSections, scoreCamps } from "./camp-search.js";
import { createHash } from "node:crypto";
import { getApps, initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, serverTimestamp } from "firebase/firestore";
import { firebaseConfig } from "./firebase-config.js";
function getDatabase() {
  const app = getApps().find(item => item.name === "summer-camps") ||
    initializeApp(firebaseConfig, "summer-camps");
  return getFirestore(app);
}

const app = express();

app.all("/", (req, res) => {
  res.type("text/plain").send(ver);
});
const allowedOrigins = [
  "https://chyve.app",
  "https://www.chyve.app",
  "http://localhost:3000",
  "http://localhost:5173",
  "https://frontpalle.vercel.app"
];

const corsOptions = {
  origin: (origin, callback) => {
    console.log("Incoming origin:", origin);

    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.error("Blocked origin:", origin);
    return callback(null, false);
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204
};
app.use(cors(corsOptions));
app.use(express.json());
app.use((req, res, next) => {
  console.log("========== INCOMING REQUEST ==========");
  console.log("Method:", req.method);
  console.log("URL:", req.originalUrl);
  console.log("Origin:", req.headers.origin);
  console.log("Content-Type:", req.headers["content-type"]);
  console.log("User-Agent:", req.headers["user-agent"]);
  console.log("======================================");
  next();
});
app.get("/api/health", (req, res) => {
  console.log("🔥 SCRAPE ROUTE ENTERED");
  console.log("Request body:", req.body);
  res.json({
    status: "ok",
    message: "backend is running aight"
  });
});
app.post("/api/scrape", async (req, res) => {
  console.log("🔥 SCRAPE ROUTE ENTERED");
  console.log("Request body:", req.body);
  //if (!process.env.SCRAPER_TOKEN || req.headers.authorization !== `Bearer ${process.env.SCRAPER_TOKEN}`) {
    //return res.status(401).json({ error: "Unauthorized." });
  //}
  const city = req.body?.city;
  const radius = Number(req.body?.radius ?? req.body?.raidus);
  if (typeof city !== "string" || !city.trim() || city.length > 100 ||
      !Number.isFinite(radius) || radius <= 0 || radius > 100) {
    return res.status(400).json({ error: "Provide a city and radius in miles (1–100)." });
  }
  // The available offline distance reference is San Francisco.
  if (!["san francisco", "san francisco, ca"].includes(city.trim().toLowerCase())) {
    return res.status(400).json({ error: "Only San Francisco is currently supported." });
  }
  console.log("[scrape] config", { openAI: !!process.env.OPENAI_API_KEY, firebase: !!firebaseConfig.projectId});
  const preferences = typeof req.body?.preferences === "string" ? req.body.preferences.trim().slice(0, 300) : "";
  const values = { city: city.trim(), radius, preferences };
  let stage = "discovery";
  try {
    const urls = seedUrls;
    console.log("[scrape] starting from camp sources", { urls: urls.length });
    stage = "crawl";
    if (!urls.length) return res.status(200).json({ camps: [] });
    const candidates = [];
    const concurrencySystem = new ConcurrencySystem({
      minConcurrency: 1,
      maxConcurrency: 2,
      loadSignals: { memory: false, cpu: false }
    });
    const crawler = new CheerioCrawler({
      concurrencySystem,
      maxRequestsPerCrawl: 12,
      maxRequestRetries: 1,
      storageBackend: new MemoryStorageBackend(),
      failedRequestHandler({ request }, error) {
        console.warn("[scrape] page skipped", {
          host: new URL(request.url).host,
          message: error?.message || request.errorMessages?.at(-1) || "Page failed"
        });
      },
      async requestHandler({ request, $, enqueueLinks }) {
        const url = request.loadedUrl || request.url;
        candidates.push(...extractSections($, url));
        await enqueueLinks({ strategy: "same-hostname", globs: ["**/*camp*", "**/*summer*"] });
      }
    });
    console.log("[scrape] crawl start");
    await concurrencySystem.start();
    try {
      await crawler.run(urls);
    } catch (error) {
      console.warn("[scrape] crawl stopped", { candidates: candidates.length, message: error.message });
      if (!candidates.length) {
        return res.status(502).json({ error: "No camp pages could be loaded. Try again later." });
      }
    } finally {
      await concurrencySystem.stop();
      await crawler.teardown();
    }
    console.log("[scrape] crawl complete", { candidates: candidates.length });
    stage = "firebase initialization";
    console.log("[scrape] firebase initialization start");
    const db = getDatabase();
    console.log("[scrape] firebase initialized");
    stage = "coordinates configuration";
    const coordinates = Object.fromEntries(
      Object.entries(JSON.parse(process.env.CAMP_COORDINATES_JSON || "{}"))
        .map(([key, value]) => [key.trim().toLowerCase(), value])
    );
    const unique = new Map();
    for (const camp of candidates) {
      const location = classifyCamp(camp, coordinates, radius);
      if (location.status === "excluded") continue;
      const key = camp.sourceUrl + "\n" + camp.name.toLowerCase();
      unique.set(key, { ...camp, ...location });
    }
    stage = "scoring";
    const camps = await scoreCamps([...unique.values()], values);
    camps.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    for (const record of camps) {
      const id = createHash("sha256").update(record.sourceUrl + "\n" + record.name.toLowerCase()).digest("hex");
      try {
        stage = "firestore write";
        await setDoc(doc(db, "summerCamps", id), { ...record, updatedAt: serverTimestamp() });
      } catch (error) {
        console.warn("[scrape] storage failed", { code: error.code || null });
      }
    }
    console.log("[scrape] complete", { camps: camps.length });
    return res.status(200).json({ camps });
  } catch (error) {
    console.error("[scrape] failed", { stage, type: error.name, code: error.code || null, message: error.message, cause: error.cause?.message || null });
    return res.status(500).json({ error: "Scrape failed. Check server logs.", stage });
  }
});

export default app;
