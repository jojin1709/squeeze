# Changelog

## v1.0.0 — 2026-12-14
- **Log & Stack-Trace Cleaner**: Preserves `npm`, `Vite`, `Python`/`pytest`, `Java`, `Rust`, and `tsc`/Vitest errors while stripping ANSI codes and merging repeated noise lines.
- **Secret & Custom Redaction**: Masks private keys, JWTs, `Bearer`/`Token`/`Cookie` headers, DB URL passwords, common API keys (`sk-`, `sk_live_`, `ghp_`, `npm_`, `glpat-`, `AKIA`, `AIza`, `xox`), plus custom comma-separated words.
- **Max Squeeze & Copy for AI**: Tight 1-line context mode with timestamp stripping, and one-click AI prompt formatting with auto-detected ecosystem context.
- **In-Browser Image Reducer**: Paste (`Ctrl+V`), drop, or upload screenshots to downscale (`1024px`/`1280px`/`1600px`) and compress locally via `<canvas>`.
- **Web Worker Tokenizer**: Off-thread `cl100k_base` token counting (`~1.0 MB` worker).
- **Apple-style Light UI**: Stat cards, drag-and-drop, sample log & sample screenshot, keyboard shortcut (`Ctrl+Enter`), Privacy & Terms modal.
