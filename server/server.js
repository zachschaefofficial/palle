import express from "express";
import cors from "cors";
import {ver} from "./version.js";
//torrin
import { CheerioCrawler, ConcurrencySystem, MemoryStorageBackend } from "crawlee";
import { classifyCamp } from "./classify.js";
import { seedUrls, extractSections, scoreActivity } from "./camp-search.js";
import { cities } from "./cities.js";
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
  const cityKey = city.trim().toLowerCase();
  const origin = cities[cityKey];
  const ageRange = req.body?.ageRange;
  const allowedAges = ["5-7", "8-10", "11-13", "14-17"];
  const allowedInterests = ["coding", "robotics", "art", "music", "sports", "dance", "science", "theater", "chess"];
  const interests = Array.isArray(req.body?.interests)
    ? [...new Set(req.body.interests.filter(value => allowedInterests.includes(value)))]
    : [];
  if (!origin || !allowedAges.includes(ageRange)) {
    return res.status(400).json({ error: "Choose a supported city and age group." });
  }
  const ages = ageRange.split("-").map(Number);
  let stage = "discovery";
  try {
    const urls = seedUrls;
    console.log("[scrape] starting from camp sources", { urls: urls.length });
    stage = "crawl";
    if (!urls.length) return res.status(200).json({ camps: [] });
    const candidates = [];
    const seen = new Set();
    const coordinates = Object.fromEntries(
      Object.entries(JSON.parse(process.env.CAMP_COORDINATES_JSON || "{}"))
        .map(([key, value]) => [key.trim().toLowerCase(), value])
    );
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
        for (const activity of extractSections($, url)) {
          if (candidates.length >= 5) break;
          const key = url + "\n" + activity.name.toLowerCase();
          if (seen.has(key)) continue;
          const location = classifyCamp(activity, coordinates, radius, origin);
          if (location.status === "excluded") continue;
          seen.add(key);
          candidates.push({ ...activity, ...location });
        }
        if (candidates.length < 5) {
          await enqueueLinks({ strategy: "same-hostname", globs: ["**/*camp*", "**/*after*school*", "**/*enrichment*", "**/*classes*"] });
        }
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
    stage = "scoring";
    const ranked = candidates.map(activity => ({
      ...activity,
      score: scoreActivity(activity, interests, ages),
      scoreSource: "local"
    })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const camps = ranked.slice(0, 1);
    // Save the winning activity when Firestore is available.
    for (const record of camps) {
      try {
        stage = "firestore write";
        const db = getDatabase();
        const id = createHash("sha256").update(record.sourceUrl + "\n" + record.name.toLowerCase()).digest("hex");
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
