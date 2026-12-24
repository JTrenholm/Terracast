# Terracast v1.0.0

An offline-first personal vitality terrarium, daily habit check-in, reflective journal, and local analytics Progressive Web App (PWA).

- **100% Client-Side & Private:** All logs, habits, goals, journal entries, and analytics stay locally on your device in IndexedDB (`terracast_db`) and `localStorage`—zero backend, zero accounts, zero tracking.
- **Living Pixel Terrarium:** An interactive HTML5 Canvas ecosystem with an autonomous companion, villagers, hydrology, and weather driven by your Physical, Mental, and Spiritual check-ins.
- **Monochrome-First Design:** Engineered for full visual clarity in both warm color mode and system-wide grayscale / black-and-white displays.
- **Calm Local Analytics Lab:** Actionable playbook cards, 28-day consistency grid, habit impact dumbbell plots, day-of-week rhythms, switchback experiments, negation-aware journal mining, and JSON/CSV export.
- **Installable Offline PWA:** Includes an offline service worker, web app manifest, customizable wellness reminders, and 1-tap `.ics` calendar exports.

## Local Development

Requires Node.js 22+.

```bash
npm install
npm run dev
```

Type-check and build for production:

```bash
npm run lint
npm run build
```

## Deploying to GitHub Pages

1. Push this repository to the `main` branch on GitHub.
2. In your repository settings, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds `dist/` with relative asset paths (`base: './'`) and publishes automatically on every push to `main` or manual workflow dispatch.
