import { cities } from "./cities.js";

// Edit these public sources to expand coverage.
export const seedUrls = [
  "https://sf-stemful.com/afterschool-enrichment-programs/",
  "https://www.sfartsed.org/programs/after-school/",
  "https://www.thecoderschool.com/locations/sf-richmond/",
  "https://leapstartafterschool.com/enrichment/",
  "https://www.techknowhowkids.com/summer-camps",
  "https://www.create-learn.us/kids-coding-camps/summer",
  "https://www.ygclasses.com/classes/in-person"
];

export function extractSections($, url, terms = []) {
  $("script, style, nav, footer, header").remove();
  const sections = [];
  const pageText = $("body").text().replace(/\s+/g, " ").slice(0, 5000);
  const cityMatches = Object.keys(cities).filter(key => pageText.toLowerCase().includes(key.replace(", ca", "")));
  const pageCity = cityMatches.length === 1 ? cityMatches[0] : null;
  const pageTitle = $("title").text().slice(0, 200);
  $("h1, h2, h3").each((_, heading) => {
    const name = $(heading).text().trim().replace(/\s+/g, " ");
    const matchesInterest = terms.some(term => term.length >= 3 && name.toLowerCase().includes(term));
    if ((!matchesInterest && !/camp|after.?school|class|enrichment|club|lesson|program|workshop/i.test(name)) || name.length > 140) return;
    const following = $(heading).nextUntil("h1, h2, h3").text();
    const text = (name + " " + (following || $(heading).parent().text()))
      .replace(/\s+/g, " ").trim().slice(0, 600);
    sections.push(makeActivity(name, text, url, pageCity, pageTitle));
  });
  if (!sections.length) {
    const name = $("h1").first().text().trim() || $("title").text().trim();
    const text = (name + " " + $("body").text()).replace(/\s+/g, " ").trim().slice(0, 600);
    if (name && /camp|after.?school|class|enrichment/i.test(text)) {
      sections.push(makeActivity(name.slice(0, 140), text, url, pageCity, pageTitle));
    }
  }
  return sections;
}

function makeActivity(name, description, sourceUrl, pageCity, pageTitle) {
  const online = /online|virtual|remote/i.test(description + " " + pageTitle);
  const inPerson = /in.person|on.site/i.test(description);
  const city = Object.keys(cities).sort((a, b) => b.length - a.length)
    .find(key => description.toLowerCase().includes(key.replace(", ca", "")));
  const age = description.match(/ages?\s*(\d{1,2})\s*[-–to]+\s*(\d{1,2})/i);
  return {
    name, description, sourceUrl,
    delivery: online && inPerson ? "hybrid" : online ? "online" : city || inPerson ? "in_person" : "unknown",
    tech: /coding|programming|robotics|computer science|artificial intelligence|\bAI\b|technology|game design/i.test(description),
    city: city || pageCity, address: null, dates: null,
    ages: age ? [Number(age[1]), Number(age[2])] : null,
    price: null
  };
}

export function matchesTerm(text, term) {
  if (term.length < 3) return false;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("\\b" + escaped, "i").test(text);
}

export function scoreActivity(activity, terms, ageRange) {
  const title = activity.name.toLowerCase();
  const text = activity.description.toLowerCase();
  const exact = terms[0] || "";
  const titleMatch = exact && matchesTerm(title, exact);
  const textMatch = exact && matchesTerm(text, exact);
  const related = terms.slice(1).filter(term => term.length >= 3 && (matchesTerm(title, term) || matchesTerm(text, term))).length;
  const relevance = titleMatch ? 55 : textMatch ? 45 : related ? Math.min(40, 20 + related * 5) : 0;
  const ageKnown = Array.isArray(activity.ages);
  const ageMatch = ageKnown && activity.ages[0] <= ageRange[1] && activity.ages[1] >= ageRange[0];
  const ageScore = ageKnown ? (ageMatch ? 25 : 0) : 10;
  const locationScore = activity.status === "eligible" ? 20 : 0;
  return Math.max(1, Math.min(100, relevance + ageScore + locationScore));
}
