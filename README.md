# Your 3D Interactive Room Portfolio

Build and publish your own cel-shaded 3D portfolio or interior-design gallery — single room or multi-room with clickable doors, seated or walkable — for **\$0**, using **plain Claude.ai or ChatGPT in your web browser** with **zero terminal commands**.

---

## Launch in 3 Steps (No Terminal Required)

### 1. Copy This Template to Your GitHub
1. Click **Use this template** → **Create a new repository** on GitHub (free account).
2. Name your repo (e.g. `my-studio`) and make it **Public** (free GitHub Actions + free hosting).

### 2. Design Your Room in Plain Claude.ai or ChatGPT
1. Open [Claude.ai](https://claude.ai) or [ChatGPT](https://chatgpt.com) (connect your GitHub repo if available, or simply attach `AGENTS.md`, `catalog.json`, and `rooms/index.json`).
2. Upload any **Pinterest screenshots, room photos, floorplan sketches, or portfolio images** you want to draw inspiration from, and paste this prompt:

> **Follow `AGENTS.md` in my repo to interview me, read my inspiration images and `catalog.json`, design my room(s), and produce updated `rooms/index.json` and `rooms/*.json` files.**

3. Commit the JSON files GitHub/AI gives you (and drop any photos or `.glb` models into `art/` via GitHub's web upload button).
   - **Your repo is public, so anyone can open what you upload.** Phone photos can contain the place they were taken: upload a screenshot of the photo instead, and leave out anything private.
4. GitHub Actions automatically builds `web/`, checks every piece with the 3D physics + 2D walkability checker, generates 4-wall + 2D floorplan previews, and tells you exact millimetre fixes if anything overlaps or blocks a walkway! To read the report, open your repo's **Actions** tab and click the latest run.

### 3. Connect Free \$0 Hosting (Pick One)

Both hosts are **100% free** and automatically redeploy whenever your repo updates `web/`. Pick the one that matches how you use your site:

| Host | Best For | Root / Output Directory | Build Command |
| --- | --- | --- | --- |
| **Vercel Hobby** *(Recommended for personal / student)* | **Non-commercial** personal & student portfolios only *(Vercel Hobby prohibits commercial use)* | `web` | *(none — static!)* |
| **Cloudflare Pages** *(Recommended for commercial / freelance)* | **Commercial**, freelance, client work, or unlimited free bandwidth | `web` | *(none — static!)* |

- **Vercel setup:** Import your GitHub repo on [vercel.com/new](https://vercel.com/new) → set **Root Directory** to `web` → **Framework Preset**: `Other` → leave Build Command empty → **Deploy**. Security headers (`web/vercel.json`) apply automatically.
- **Cloudflare Pages setup:** Go to **Workers & Pages → Create → Pages → Connect to Git** → pick your repo → set **Build output directory** to `web` → leave Build Command empty → **Save and Deploy**. Security headers (`web/_headers`) apply automatically.

---

## What's Included Out of the Box

- **Studio (`rooms/main.json`):** Seated cel-shaded study with oak boards, wainscoting, daylight window, desk, bookcase, artwork, and a hinged panelled door.
- **Design Gallery (`rooms/gallery.json`):** Walkable interior-design showcase (`mode: "walk"`, tap-to-glide + `WASD`) with herringbone floor, Crittall garden window, boucle sofa, travertine coffee table, fluted sideboard, arch mirror, drafting desk, sculpture plinth, and interactive **Showcase** project panels (gallery carousel, before/after slider, clickable hex swatches, specs).
