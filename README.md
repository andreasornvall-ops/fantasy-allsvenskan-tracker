# Fantasy Allsvenskan Tracker

Mobilanpassad PWA för att följa **prisrörelser**, **form & statistik**, **spelschema** och **din egen trupp & bevakningslista** i Fantasy Allsvenskan – helt gratis att drifta via GitHub Actions och GitHub Pages.

## Funktioner

- **Prisrörelser**: Bekräftade prisökningar (grönt) och prissänkningar (rött) loggade i `public/data/price-history.json`, topplistor för **Nära prishöjning** och **Nära prissänkning** baserat på nettoövergångar i relation till ägarskap %, samt snabbfilter för din trupp och bevakning.
- **Form & Stats**: Sökbar och sorterbar tabell med filter för position (`MV`, `FÖR`, `MIT`, `ANF`), lag, maxpris och spelklara. Stöd för att importera egen **CSV eller JSON** (t.ex. `xG`, `xGA`, `xT`, `TiB`) lokalt i webbläsaren.
- **Spelschema**: Kommande 5 omgångar per lag med färgkodad svårighetsgrad (FDR 1–5) och hemma/borta-markering, sorterbar efter lättast schema kommande 3 eller 5 matcher.
- **Min Trupp & Bevakning**: Stjärnmarkera spelare till trupp (med startelva/bänk-rotering) eller bevakningslista (sparas i `localStorage`), med samlade pris- och skadevarningar.
- **Lågsäsongssäkert**: Om Fantasy Allsvenskans API är stängt eller returnerar tom data inför ny säsong faller datapipelinen smidigt tillbaka på `public/data/mock-fallback.json` utan att krascha bygget.
- **PWA**: Redo att läggas till på hemskärmen i Android (`manifest.json`, service worker och ikoner).

## Lokal utveckling

```bash
npm install
npm run fetch-data   # Hämtar aktuell data (eller använder fallback vid lågsäsong)
npm run dev          # Startar utvecklingsservern
npm run build        # Typkontrollerar och bygger för produktion
```

## Publicering på GitHub Pages

1. Pusha repot till `main` på GitHub.
2. Gå till **Settings → Pages** och välj **Source: GitHub Actions**.
3. Workflowet `.github/workflows/deploy.yml` bygger och publicerar appen till `https://<användare>.github.io/fantasy-allsvenskan-tracker/`.
4. Workflowet `.github/workflows/update-data.yml` kör `scripts/fetch-data.mjs` automatiskt var 6:e timme (och kan köras manuellt via **Actions → Uppdatera Fantasy Allsvenskan-data → Run workflow**).
