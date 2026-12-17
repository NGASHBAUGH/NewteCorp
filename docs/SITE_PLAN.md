# Site Redesign Plan

Status: assessment only. No redesign work has started. Other agents are still finishing work in `events/` and `games/frontier/`; leave those folders alone until they're done.

## 1. Where the site stands

The site is one `index.html` (about 510 lines) with six "pages" that `js/main.js` shows and hides by URL hash. It uses no framework and no build step, with one stylesheet (`css/style.css`). The theme is "Foothills": brown, gold and sage colors, Georgia headings, and an SVG hills-and-oaks hero.

The repo also holds three things the main site doesn't link to:

| Thing | Where | State |
|---|---|---|
| Wyoming Wrangler (Three.js game) | `games/wyoming-wrangler.html` | Not linked anywhere (replaced on the "Game" page) |
| Frontier Realms (turn-based strategy, installable as a phone app) | `games/frontier/` | Linked as the "Game" page, in an iframe |
| Events tracker (Python pipeline and a filterable page) | `events/` | Not linked; marked `noindex`, so it's personal |

## 2. Problems to fix (do these whatever the redesign looks like)

Ordered by how much they matter.

1. **The contact form doesn't work.** `js/main.js` still posts to `formspree.io/f/YOUR_FORM_ID`, so every send fails. The fallback opens `mailto:?subject=…` with **no address**, so the message goes nowhere. This is the site's main conversion path. Fix: set up a real Formspree (or similar) form ID, and put your address in the fallback `mailto:`.
2. **Unclear audience.** The nav says "Web & App Developer", the hero pitches small-business websites, and the About and Work pages now describe an analytics and product leader. The redesign needs one primary audience. See decision D1 below.
3. **The game loads on every visit.** The game iframe has its `src` set in the HTML, so Frontier Realms (about 150 KB of its own code plus about 600 KB of Three.js) downloads even if nobody opens the Game page. Set `src` only when the Game page is opened.
4. **Filter bug on the Work page.** Clicking two filters quickly can hide a card that should show: the hide is a `setTimeout` that the next click doesn't cancel (`js/main.js`, the `.filter-btn` handler).
5. **Leftover code.** `triggerSkillBars()` and `.skill-bar` CSS animate elements that no longer exist.
6. **Weak for search and link previews.** Everything is under one URL with hash routes. There are no Open Graph or Twitter tags (shared links show no preview), no `sitemap.xml`, and no LocalBusiness structured data, which matters for "web developer Grass Valley" searches.
7. **Accessibility gaps.** The mobile menu button has no `aria-expanded`. The animations ignore `prefers-reduced-motion`. Page changes don't move keyboard focus.
8. **Work files in the public root.** `logo-concepts.html` and `generate_bison_logo.py` are served publicly. Move them to `/dev` or out of the deployed site.
9. **No real visuals on the Work page.** Every card uses a gradient and an icon. Real screenshots, or the interactive demos below, would make a much stronger case.

## 3. Decisions to make before starting

- **D1: Primary audience.** (a) Local small-business clients, (b) employers and recruiters, or (c) both, with separate paths. **Recommendation: (c).** Lead with "I build useful tools", then give two clear doors: "Hire me for a project" (services and contact) and "My professional work" (resume-style Work page, résumé PDF, LinkedIn).
- **D2: Structure.** Keep the hash-routed single page, or move to real pages (`/work/`, `/about/`, `/play/`). **Recommendation: real pages, still plain HTML/CSS/JS with no build step.** It's better for search, sharing and the back button, and still deploys to GitHub Pages as-is. If shared parts (nav and footer) get annoying to copy between pages, add a tiny build step (Eleventy or Vite) then, not now.
- **D3: Visual direction.** Keep the Foothills/bison identity but modernize it, or start over. **Recommendation: keep the identity.** The bison and Western theme tie the site, both games and the events page together, and that's memorable. Modernize the type (a real web font for headings), spacing and the cards.

## 4. Fun features

Each one is on-brand (foothills, bison, Western, data) and also shows off a skill. Effort: S = an afternoon, M = a day or two, L = several days.

### Show the skills
| Feature | What it is | Effort |
|---|---|---|
| **Interactive case studies** | Each Work card opens a small live demo with made-up data. Example: a resource-allocation drill-down (study → function → role) like the real React app. It proves the skill without exposing employer data. | L |
| **Foothills dashboard** | A small live panel: Grass Valley weather, sunrise and sunset, a count of upcoming events. Uses Open-Meteo (free, no API key) and the existing `events/data/events.json`. A working dashboard on a dashboard builder's site. | M |
| **Project estimator** | A 4-question quiz on the Contact page ("What do you need? How many users? Existing system?") that suggests a project shape and fills in the form. | M |

### Make it playful
| Feature | What it is | Effort |
|---|---|---|
| **Live sky** | The hero sky, sun and colors follow the real time of day in Grass Valley: dawn, noon, golden hour, and stars at night. Optionally a seasonal touch (fall oaks, snow). | S–M |
| **Roaming bison** | A small bison walks along the hills or the footer now and then. Click it and it stampedes, or it links to the game. | S |
| **Arcade page** | Replace "Game" with "Play", a hub for Wyoming Wrangler and Frontier Realms with card art, "how to play" notes, and best scores saved in the browser. Each game loads only when it's picked. | M |
| **Command palette** | Ctrl+K (or `/`) opens a search box to jump to pages, projects or games. Typing `wrangle` launches the game. Developers notice this. | S |
| **Easter egg and badges** | The Konami code sets off a bison stampede. Light badges for "visited every page", "tamed a bison" or "won a Frontier game", saved in the browser. | S |

### Suggested picks
If you only do three: **live sky**, **arcade page**, and **one interactive case study**. They cover delight, games and professional credibility with modest effort.

## 5. Suggested order

1. **Fix the basics** (section 2, items 1, 3, 4, 5, 8). Small changes that keep the current look. Can be done before the redesign.
2. **Decide D1–D3.**
3. **Restructure** into real pages, with shared nav and footer, meta and Open Graph tags, sitemap, and structured data.
4. **Restyle** with an updated type scale, cards, and a reduced-motion setting.
5. **Add features**: live sky, arcade, then case studies, then the rest.
6. **Check**: Lighthouse (performance, accessibility, SEO), real phone testing, and a contact form test send.

## 6. Content already updated

- The Work page has four new project cards from the résumé (two Apps, two Data).
- The About page now matches the résumé: 6+ years in analytics and product, highlights, skill tags, and education.
- The meta description now matches. The nav subtitle still says "Web & App Developer" until D1 is decided.
