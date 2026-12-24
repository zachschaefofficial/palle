const firebaseConfig = {
  apiKey: "AIzaSyBrtAj7JWcap_7zpNEK7MXjAorjm63pYXw",
  authDomain: "palle-0.firebaseapp.com",
  projectId: "palle-0",
  storageBucket: "palle-0.firebasestorage.app",
  messagingSenderId: "252611841157",
  appId: "1:252611841157:web:b9b0c4c17aee2dd901adec",
  measurementId: "G-23WD8J9BQT"
};

const form = document.querySelector("#search");
const button = form.querySelector("button");
const loading = document.querySelector("#loading");
const message = document.querySelector("#message");
const list = document.querySelector("#camps");

async function findCamps(values) {
  const response = await fetch("https://pallem.vercel.app/api/scrape", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + values.get("token")
    },
    body: JSON.stringify({
      city: values.get("city"),
      radius: Number(values.get("radius")),
      preferences: values.get("preferences") || ""
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data.camps;
}

function addCamp(camp) {
  const card = document.createElement("article");
  const title = document.createElement("h2");
  title.textContent = camp.name;
  card.append(title);

  const details = [
    camp.description,
    camp.city,
    camp.dates,
    camp.ages,
    camp.price,
    camp.status,
    camp.score == null ? null : "Match score: " + camp.score + "/100"
  ];

  if (camp.distanceMiles != null) {
    details.push(camp.distanceMiles + " miles");
  }

  for (const detail of details) {
    if (!detail) continue;

    const line = document.createElement("p");
    line.textContent = detail;
    card.append(line);
  }

  const url = new URL(camp.sourceUrl);
  if (url.protocol === "http:" || url.protocol === "https:") {
    const link = document.createElement("a");
    link.href = url.href;
    link.textContent = "Camp website";
    card.append(link);
  }

  list.append(card);
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  loading.hidden = false;
  button.disabled = true;
  message.textContent = "";
  list.replaceChildren();

  try {
    const camps = await findCamps(new FormData(form));
    message.textContent = camps.length + " camps found";

    for (const camp of camps) {
      addCamp(camp);
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    loading.hidden = true;
    button.disabled = false;
  }
});
