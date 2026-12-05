# Sunborn showcase site

The public landing page and playground for Sunborn. It is a static Next.js
export, published to GitHub Pages by `.github/workflows/pages.yml`, and is
separate from the operator dashboard in `frontend/`.

- `/` explains what Sunborn does: an animated hero, a live preview of the
  playground, how exact and semantic caching work, the guardrails, measured
  performance (every figure links to its result file) and the architecture.
- `/playground/` is a conversational sandbox. Send prompts and watch each one's
  decision path: normalize, exact lookup, semantic lookup, guardrails, model.

Layout of the code:

- The home page is built on the Long Exposure Agency Template by Kedhareswer
  Naidu (MIT), vendored and adapted in
  `src/components/template/long-exposure.tsx`. Its WebGL pictures, prism hero,
  tabs, process timeline and evidence pages are the template's; the sample
  agency content was removed and every figure now comes from a result file
  in this repository (see the comment at the top of
  `src/components/site/home.tsx`).
- `src/components/site/home.tsx` fills the template with Sunborn's content and
  embeds the live playground preview.
- `src/app/globals.css` holds the design tokens (matched to the template's
  palette and its Newsreader / Figtree type), buttons, nav and footer.
  `decision.css`, `playground.css` and `preview.css` style the playground,
  the decision path and the home page preview.
- `src/components/site/decision-path.tsx` is the decision visualization, and
  `use-playground.ts` the playground state shared by the home page preview
  and the playground page.
- `src/lib/decision.ts` turns a simulated or live result into decision stages.
  Stages the gateway does not report in Live mode are shown as "not reported"
  rather than guessed.

Fonts (Newsreader, Figtree, JetBrains Mono) are self-hosted through
Fontsource. The template's pictures render only while on screen, and its
motion stops under `prefers-reduced-motion`.

## Develop

```bash
cd site
npm install
npm run dev        # http://localhost:3001
npm test           # simulator unit tests
npm run lint       # type check
npm run build      # static export into site/out
```

To check the exact Pages build locally:

```bash
PAGES_BASE_PATH=/Sunborn npm run build
```

## Playground modes

**Simulation** runs entirely in the browser (`src/lib/sim-cache.mjs`). It
follows the same decision order as the gateway (exact match, semantic match,
guardrails, origin) with simplified matching, and labels its latency and cost
figures as illustrative. It needs no gateway and no API key, so it is what
public visitors see by default.

**Live gateway** sends prompts from the visitor's browser straight to a
Sunborn gateway they run themselves, through the OpenAI-compatible
`/v1/chat/completions` endpoint, and reads `sunborn_cached` and
`sunborn_tier` from the response. Nothing is proxied through GitHub, and no
provider key is ever in this site.

### Running Live mode against your own gateway

1. Put your provider key in `deploy/.env` (git ignores it). For Gemini:

   ```bash
   echo "GEMINI_API_KEY=your-key" >> deploy/.env
   ```

   Leave out any key you don't have instead of setting it empty. With no
   provider key the gateway answers from its built-in mock origin.

2. Start the stack from the repo root:

   ```bash
   docker compose -f deploy/docker-compose.yml up -d --build
   ```

3. Open the playground (Pages URL or `npm run dev`), switch to **Live
   gateway**, and fill in:
   - Gateway URL: `http://localhost:8080`
   - Sunborn API key: the gateway's `SUNBORN_ADMIN_KEY` for local testing (the
     compose file sets a development default), or a scoped key created with
     `POST /v1/auth/credentials`.
   - Model: `gemini-3.5-flash-lite` or any other `gemini-*` model.

4. Click **Test connection**, then send a prompt twice.

### If Live mode can't connect

- **CORS:** the compose file allows `localhost:3000`, `localhost:3001` and
  `https://monkey0-9.github.io`. If the site is served from anywhere else,
  set `SUNBORN_CORS_ALLOWED_ORIGINS` in `deploy/.env`.
- **Local network permission:** browsers treat a public HTTPS page calling
  `http://localhost` specially. Chrome asks for permission to access devices
  on your local network; allow it. Firefox allows it. Safari blocks it, so
  use `npm run dev` locally instead.

## Publishing

In the repository's **Settings → Pages**, set **Source** to **GitHub
Actions** once. After that, every push to `main` that touches `site/` builds
and deploys the site to `https://monkey0-9.github.io/Sunborn/`.
