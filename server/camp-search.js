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

export function extractSections($, url) {
  $("script, style, nav, footer, header").remove();
  const sections = [];
  $("h1, h2, h3").each((_, heading) => {
    const name = $(heading).text().trim().replace(/\s+/g, " ");
    if (!/camp|after.?school|class|coding|robotics|art|music|dance|sport|enrichment|theater|theatre|chess/i.test(name) || name.length > 140) return;
    const following = $(heading).nextUntil("h1, h2, h3").text();
    const text = (name + " " + (following || $(heading).parent().text()))
      .replace(/\s+/g, " ").trim().slice(0, 600);
    sections.push(makeActivity(name, text, url));
  });
  if (!sections.length) {
    const name = $("h1").first().text().trim() || $("title").text().trim();
    const text = (name + " " + $("body").text()).replace(/\s+/g, " ").trim().slice(0, 600);
    if (name && /camp|after.?school|class|enrichment/i.test(text)) {
      sections.push(makeActivity(name.slice(0, 140), text, url));
    }
  }
  return sections;
}

function makeActivity(name, description, sourceUrl) {
  const online = /online|virtual|remote/i.test(description);
  const inPerson = /in.person|on.site/i.test(description);
  const city = Object.keys(cities).sort((a, b) => b.length - a.length)
    .find(key => description.toLowerCase().includes(key.replace(", ca", "")));
  const age = description.match(/ages?\s*(\d{1,2})\s*[-–to]+\s*(\d{1,2})/i);
  return {
    name, description, sourceUrl,
    delivery: online && inPerson ? "hybrid" : online ? "online" : city || inPerson ? "in_person" : "unknown",
    tech: /coding|programming|robotics|computer science|artificial intelligence|\bAI\b|technology|game design/i.test(description),
    city: city || null, address: null, dates: null,
    ages: age ? [Number(age[1]), Number(age[2])] : null,
    price: null
  };
}

export function scoreActivity(activity, interests, ageRange) {
  const text = (activity.name + " " + activity.description).toLowerCase();
  const matches = interests.filter(interest => {
    const terms = {
      coding: /coding|programming|computer science|software/,
      robotics: /robot|lego|engineering/,
      art: /art\b|painting|drawing|craft|design/,
      music: /music|piano|guitar|singing|instrument/,
      sports: /sport|soccer|basketball|tennis|swim|athletic/,
      dance: /dance|ballet|hip.hop/,
      science: /science|stem|steam|experiment/,
      theater: /theater|theatre|drama|acting/,
      chess: /chess/
    };
    return terms[interest]?.test(text);
  });
  const interestScore = interests.length ? Math.round(50 * matches.length / interests.length) : 25;
  const ageKnown = Array.isArray(activity.ages);
  const ageMatch = ageKnown && activity.ages[0] <= ageRange[1] && activity.ages[1] >= ageRange[0];
  const ageScore = ageKnown ? (ageMatch ? 30 : 0) : 12;
  const locationScore = activity.status === "eligible" ? 20 : 8;
  return Math.max(1, Math.min(100, interestScore + ageScore + locationScore));
}
