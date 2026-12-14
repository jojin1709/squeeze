<p align="center">
  <img src="docs/assets/logo.png" width="110" height="110" alt="Squeeze Logo" />
</p>

<h1 align="center">Squeeze</h1>

<p align="center"><em>Smaller logs &amp; screenshots, fewer tokens.</em></p>

<p align="center"><em>Clean noisy error logs, hide secrets, and compress screenshots before pasting into AI — 100% in your browser.</em></p>

<p align="center">
  <a href="https://squeezelog.vercel.app"><img src="https://img.shields.io/badge/Live%20App-squeezelog.vercel.app-0071e3?style=flat-square" alt="Live App"></a>
  <a href="https://www.producthunt.com/products/squeeze-3?launch=squeeze-3"><img src="https://img.shields.io/badge/Product%20Hunt-Live-da552f?style=flat-square&logo=producthunt&logoColor=white" alt="Product Hunt"></a>
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-30363d?style=flat-square" alt="License"></a>
  <img src="https://img.shields.io/badge/Privacy-100%25%20Browser-10b981?style=flat-square" alt="100% Browser">
</p>

<p align="center">Zero backend · Zero AI API calls · Zero tracking · Paste, Clean, Copy, Ask AI</p>

<p align="center">Made in India 🇮🇳 by <a href="https://github.com/jojin1709">JOJIN JOHN</a> · <a href="https://github.com/sponsors/jojin1709">❤️ Sponsor me</a> · <a href="https://www.linkedin.com/in/jojin-john/">LinkedIn</a></p>

<p align="center">
  <a href="https://squeezelog.vercel.app">
    <img src="docs/assets/demo.gif" alt="Squeeze Live Demo — Clean Logs, Mask Secrets, Copy for AI & Compress Screenshots" width="100%" />
  </a>
  <br />
  <sub>15-second walkthrough · <a href="https://squeezelog.vercel.app">Try Squeeze live in your browser</a></sub>
</p>

---

## Why Squeeze

- **Smart Log Trimming** — Strips ANSI codes, merges repeated noise lines (`(x200)`), and keeps errors, stack traces, and surrounding context intact.
- **Secret & Custom Redaction** — Automatically masks private keys, JWTs, `Bearer`/`Token` headers, database URL passwords, and API keys (`sk-`, `sk_live_`, `ghp_`, `npm_`, `glpat-`, `AKIA`, `AIza`, `xox`), plus any custom words you specify.
- **In-Browser Screenshot Reducer** — Paste (`Ctrl+V`), drop, or upload oversized `.png`/`.jpg`/`.webp` screenshots to downscale and compress locally via HTML5 `<canvas>` with one-click **Copy image** or **Download**.
- **Project `.zip` Cleaner** — Drop or upload a `.zip` archive to strip `node_modules/`, `.git/`, `dist/`, `.exe`, `.iso`, binaries, and lockfiles (plus mask secrets in source files) before uploading to Claude or ChatGPT.
- **Copy for AI** — Prepends an auto-detected context summary (`Context: Python | Key line: KeyError: 'id'`) above a fenced code block so AI models understand the issue faster.
- **Fast Web Worker Token Counting** — Estimates `cl100k_base` GPT tokens off the main thread so large logs stay responsive.
- **Max Squeeze Mode** — Tightens context from 3 lines to 1 line and strips ISO timestamps when you need maximum token reduction.

---

## Screenshots

| Home | Cleaned Log &amp; Stats |
| :---: | :---: |
| <img src="docs/assets/home.png" alt="Squeeze Home Screen" width="100%" /> | <img src="docs/assets/cleaned.png" alt="Cleaned Log with Masked Secrets and Token Stats" width="100%" /> |
| **Image &amp; Screenshot Reducer** | **Project `.zip` Cleaner** |
| <img src="docs/assets/images.png" alt="In-Browser Screenshot Reducer" width="100%" /> | <img src="docs/assets/zip.png" alt="In-Browser Project .zip Cleaner" width="100%" /> |
| **Mobile View (375px)** | |
| <img src="docs/assets/mobile.png" alt="Responsive Mobile Layout" width="240" /> | |

---

## Supported Ecosystems

| Input | What Squeeze Preserves / Optimizes |
| --- | --- |
| **npm / Node** | `npm ERR!`, `npm error`, `ERESOLVE`, `ENOENT`, `EACCES`, `ECONNREFUSED`, stack frames |
| **Vite / Rollup / esbuild** | Build failures, Rollup unresolved imports, `✘ [ERROR]` code snippets |
| **Python / pytest** | `Traceback`, `File "...", line ...`, exceptions, multi-line `E   ...` pytest diffs |
| **Java / Maven / Gradle** | `Exception in thread`, `at ...`, `Caused by:`, `... N more` |
| **Rust / Cargo** | `error[E...]`, `--> file:line:col`, `thread ... panicked`, `stack backtrace:` |
| **Screenshots / Images** | Resizes to `1024px` / `1280px` / `1600px`, exports compressed `.webp`/`.jpg` & clipboard `.png` |
| **Projects (`.zip`)** | Strips `node_modules/`, `.git/`, `dist/`, `.exe`, `.iso`, binaries & lockfiles; masks secrets in text files |

---

## Architecture

```mermaid
flowchart LR
    UI["src/App.tsx (React + Tailwind)"] --> W["src/worker.ts (Web Worker)"]
    W --> CLN["src/lib/clean.ts (Log & Secret Cleaner)"]
    W --> TOK["gpt-tokenizer (cl100k_base)"]
    UI --> IMG["src/lib/image.ts (Canvas Image Reducer)"]
    UI --> ZIP["src/lib/zip.ts (fflate .zip Cleaner)"]
    ZIP --> CLN
```

| File | Responsibility |
| --- | --- |
| [`src/App.tsx`](src/App.tsx) | Apple-style light UI, `Logs & Text` / `Images` / `Projects (.zip)` modes, stat cards, drag-and-drop, clipboard & file actions. |
| [`src/lib/clean.ts`](src/lib/clean.ts) | ANSI stripping, error/trace detection, duplicate merging, secret & custom word masking, `summarizeLog()`. |
| [`src/lib/image.ts`](src/lib/image.ts) | In-browser `<canvas>` screenshot resizing, `.webp`/`.jpg` compression, and sample screenshot generator. |
| [`src/lib/zip.ts`](src/lib/zip.ts) | In-browser `fflate` `.zip` filtering (`node_modules`, `.git`, binaries, lockfiles) and secret redaction. |
| [`src/worker.ts`](src/worker.ts) | Off-thread log cleaning and `cl100k_base` token counting. |
| [`src/lib/clean.test.ts`](src/lib/clean.test.ts) | Unit tests for npm, Vite, Python, pytest, Java, Rust, `tsc`, secrets, tight mode, and 50k-line performance. |
| [`src/lib/zip.test.ts`](src/lib/zip.test.ts) | Unit tests for `.zip` path filtering and secret masking in archived source files. |

---

## Limits

- Token counts are estimates (`cl100k_base` GPT tokenizer, not Claude's).
- Secret masking is pattern-based. Always review output before sharing sensitive logs.
- Error detection is keyword-based. Compare with the original log if anything looks missing.

---

## Sponsors

<p align="center">
  If <strong>Squeeze</strong> saved you tokens or debugging time, consider supporting development.
</p>

<p align="center">
  <a href="https://github.com/sponsors/jojin1709"><img src="https://img.shields.io/badge/Sponsor_on_GitHub-%E2%9D%A4-db61a2?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub"></a>
  <a href="https://buymeacoffee.com/jojin1709"><img src="https://img.shields.io/badge/Buy_me_a_coffee-%E2%98%95-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

---

## License & Policies

© 2026 **JOJIN JOHN**. All Rights Reserved.  
This software is proprietary — see [LICENSE](LICENSE) for full terms.

- [LICENSE](LICENSE) · [PRIVACY.md](PRIVACY.md) · [TERMS.md](TERMS.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [CHANGELOG.md](CHANGELOG.md)

<p align="center">
  <sub>Developed by <strong>JOJIN JOHN</strong> · <a href="https://www.linkedin.com/in/jojin-john/">LinkedIn</a> · <a href="mailto:jojinn1709@gmail.com">jojinn1709@gmail.com</a></sub>
</p>
