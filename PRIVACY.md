# Privacy Policy

**Effective Date:** December 14, 2026  
**Developer:** JOJIN JOHN

Squeeze is designed with a strict **100% local, zero-collection** architecture.

## What Squeeze Does Not Collect
- **No logs, text, or images leave your device.** All log cleaning, secret redaction, token counting (via Web Worker), and screenshot compression (via HTML5 `<canvas>`) execute locally in your browser.
- **No backend servers.** Squeeze has no API server or database.
- **No AI API calls.** Squeeze prepares your content for AI tools; it never sends your data to any AI provider.
- **No analytics, cookies, or tracking.** Squeeze does not use Google Analytics, telemetry, fingerprinting, or tracking cookies.

## Clipboard & File Handling
- Files you upload or drop are read strictly in-memory by your browser (`File.text()` / `createImageBitmap()`).
- Clipboard actions (**Copy**, **Copy for AI**, **Copy image**) only run when you explicitly click those buttons.

## Hosting
Squeeze is served as static files via Vercel. Standard web server connection logs (such as IP address for delivering static assets) are governed by Vercel's infrastructure privacy policy.

## Contact
Questions about this Privacy Policy? Reach out at [jojinn1709@gmail.com](mailto:jojinn1709@gmail.com).
