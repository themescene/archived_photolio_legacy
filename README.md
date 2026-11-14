# Photolio · Legacy Web Frontend

Photolio connects NFC keepsakes with shared photographs, video, audio, and writing. This repository contains the original Vue web application and the public product website.

The current cross-platform application is maintained in [Photolio_uniapp](https://github.com/themescene/Photolio_uniapp). This repository remains available for the legacy web experience and product-site assets.

## Stack

Vue 3, TypeScript, Vite, Pinia, Vue Router, and Tailwind CSS. The frontend connects to a separately deployed backend; backend credentials do not belong in this repository.

## Development

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Configure public API and analytics endpoints in `.env.local`. Vite exposes `VITE_*` variables to the browser: never put API secrets, private tokens, signing keys, or passwords in them. Sensitive credentials must remain in the backend's private environment.

```sh
npm run type-check
npm run build-only
```

## Structure

- `src/views/`: application pages, including upload, playback, collections, and NFC entry points.
- `src/components/`: interface components and media interactions.
- `src/stores/`: shared application state.
- `public/about.html`: bilingual product website.
- `public/about/`: product photographs, illustrations, and organization marks.
- `dist/`: legacy release output; product-site changes also update its static copy.

## Product website

Open `/about.html`. Visitors can switch between Chinese and English. Direct links support `?lang=en` or `?lang=zh`, with `#about` for the reliability section and `#album` for memory books.

The current product is available at [hxiazi.com](https://hxiazi.com/), and the legacy app at [old.hxiazi.com](https://old.hxiazi.com/).

## Repository hygiene

Local environment files, editor/agent settings, dependencies, and private operational notes are excluded from version control. `.env.example` documents public configuration only. Product photographs and third-party organization marks remain the property of their respective owners; this repository does not grant rights to reuse them.
