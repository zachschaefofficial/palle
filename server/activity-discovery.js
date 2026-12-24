import { load } from "cheerio";
import { seedUrls } from "./camp-search.js";
import { cities } from "./cities.js";
import { distanceMiles } from "./classify.js";

const searchCache = new Map();
const relatedTerms = {
  coding: ["programming", "computer science"],
  robotics: ["robot building", "engineering"],
  art: ["painting", "drawing", "visual arts"],
  music: ["instrument lessons", "choir"],
  sports: ["athletics", "sports classes"],
  dance: ["ballet", "hip hop dance"],
  science: ["STEM", "science experiments"],
  theater: ["theatre", "drama"],
  chess: ["chess club", "chess lessons"],
  pottery: ["ceramics", "clay art", "pottery studio"],
  soccer: ["football", "soccer training"],
  painting: ["visual arts", "art studio"],
  ballet: ["dance classes", "ballet school"],
  piano: ["piano lessons", "music lessons"],
  gymnastics: ["gymnastics classes", "tumbling"]
};

export function interestTerms(interest) {
  const words = (interest.toLowerCase().match(/[a-z0-9]+/g) || []).filter(word => word.length >= 3 && !["the", "and", "for", "with", "kids"].includes(word));
  return [...new Set([interest.toLowerCase(), ...(relatedTerms[interest.toLowerCase()] || []), ...words])]
    .filter(Boolean);
}

function queriesFor(city, ages, interest) {
  const base = interest.trim().replace(/[^a-zA-Z0-9 -]/g, " ").slice(0, 80);
  const place = city.replace(/, ca$/i, "");
  const age = ages.join("-");
  const terms = interestTerms(base).slice(0, 4);
  const origin = cities[city];
  const nearby = Object.entries(cities)
    .filter(([key, point]) => key !== city && distanceMiles(origin, point) <= 25)
    .sort((a, b) => distanceMiles(origin, a[1]) - distanceMiles(origin, b[1]));
  const places = nearby.filter((_, index) => index % Math.max(1, Math.floor(nearby.length / 4)) === 0)
    .slice(0, 4).map(([key]) => key.replace(/, ca$/, ""));
  return [...new Set([
    `"${base}" kids classes "${place}" ages ${age}`,
    `"${base}" after school "${place}" kids`,
    `"${base}" summer camp "${place}" children`,
    ...terms.map(term => `${term} youth programs ${place} ages ${age}`),
    `"${base}" kids online classes ages ${age}`,
    `"${base}" youth lessons studio club ${place}`,
    `"${base}" children workshops ${place}`,
    ...places.map(local => `"${base}" kids classes "${local}"`)
  ])].slice(0, 15);
}

// Bing's public RSS search is an unofficial endpoint and may be unavailable.
async function searchRss(query) {
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "rss");
  url.searchParams.set("count", "20");
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Search HTTP ${response.status}`);
  const xml = load(await response.text(), { xmlMode: true });
  return xml("item").map((_, item) => ({
    url: xml(item).find("link").text().trim(),
    title: xml(item).find("title").text(),
    snippet: xml(item).find("description").text()
  })).get().filter(item => {
    try {
      const link = new URL(item.url);
      return ["http:", "https:"].includes(link.protocol) && !/(^|\.)bing\.com$/i.test(link.hostname);
    } catch { return false; }
  });
}

export async function discoverActivities(city, ages, interest) {
  const key = JSON.stringify([city, ages, interest.toLowerCase()]);
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.time < 10 * 60 * 1000) return cached.urls;

  const queries = queriesFor(city, ages, interest);
  const results = [];
  // Search in small groups to avoid sending all requests at once.
  for (let i = 0; i < queries.length; i += 3) {
    const group = await Promise.allSettled(queries.slice(i, i + 3).map(searchRss));
    for (const result of group) {
      if (result.status === "fulfilled") results.push(...result.value);
      else console.warn("[search] query failed", result.reason?.message);
    }
  }
  const terms = interestTerms(interest);
  const unique = new Map();
  for (const item of results) {
    const url = new URL(item.url);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_|^(gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
    }
    const text = (item.title + " " + item.snippet).toLowerCase();
    const relevance = terms.filter(term => text.includes(term)).length * 3 +
      (/camp|after.?school|class|youth|kids|children/i.test(text) ? 2 : 0);
    const previous = unique.get(url.href);
    if (!previous || previous.relevance < relevance) unique.set(url.href, { url: url.href, relevance });
  }
  // Prefer relevant pages while limiting repeated results from a single host.
  const ranked = [...unique.values()].sort((a, b) => b.relevance - a.relevance);
  const hosts = new Map();
  const urls = [];
  for (const item of ranked) {
    const host = new URL(item.url).hostname;
    if ((hosts.get(host) || 0) >= 3) continue;
    hosts.set(host, (hosts.get(host) || 0) + 1);
    urls.push(item.url);
    if (urls.length >= 100) break;
  }
  if (!urls.length) urls.push(...seedUrls);
  if (searchCache.size >= 100) searchCache.delete(searchCache.keys().next().value);
  searchCache.set(key, { urls, time: Date.now() });
  return urls;
}
