# Summer camps

Open `index.html` through the deployed Vercel site. Enter San Francisco, a radius in miles and the scraper token, then select Find camps. The page waits for the POST response and displays the returned camps.

## Architecture

- `index.html` sends `POST /api/scrape` with JSON `{"city":"San Francisco","radius":25}`.
- `api/scrape.js` forwards the request to `server/server.js`.
- The handler discovers starting pages with OpenAI web search, crawls them with Crawlee's CheerioCrawler, extracts camp details with OpenAI, filters locations and writes results to Firestore.
- The response contains `{"camps":[...]}`. The page renders these records after the request completes.

The crawl starts only after a valid POST. Cheerio reads HTML without a browser, so JavaScript-only pages may be incomplete. The old local script is no longer needed.

## Run

1. Install Node.js 22+ and run `npm install` from the project root.
2. Configure Vercel environment variables `OPENAI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON` and `SCRAPER_TOKEN`. Use the full Firebase service-account JSON as a single value. Optionally set `OPENAI_MODEL`, `OPENAI_SEARCH_MODEL` and `CAMP_COORDINATES_JSON`.
3. Deploy the project root to Vercel. Open its homepage and enter the same scraper token. The token is entered manually because it is not embedded in the HTML.
4. For local development, set the variables in the root `.env.local` and run `npx vercel dev`, then open the displayed URL. Run `npm test` for the filter tests.

The existing `server/.env` is a local file. Copy the needed values into Vercel project environment settings for deployment. Keep credentials out of committed files. The old Firecrawl and travel-time variables are unused.

## Location

Only San Francisco is currently supported as the reference city. Both `radius` and the earlier spelling `raidus` are accepted. Online tech camps qualify anywhere. In-person and hybrid camps use approximate straight-line distance from (37.7749, -122.4194). Locations within the radius qualify, the next five miles receive `needs_review`, and farther locations are excluded. Unknown locations receive `needs_review`.

City centers in `server/cities.js` provide coarse estimates. Optionally supply `CAMP_COORDINATES_JSON` as an object mapping exact extracted addresses to [latitude, longitude] arrays for more precise results. Search and extraction incur OpenAI charges. Vercel execution limits may interrupt long crawls. Existing Firestore records are updated by source URL and camp name, and stale records are not removed.
