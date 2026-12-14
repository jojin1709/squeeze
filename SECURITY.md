# Security Policy

## Reporting a Vulnerability or Secret-Masking Bypass
If you discover a security issue, XSS vector, or a common secret format that Squeeze fails to redact, please report it responsibly:

- **Email:** [jojinn1709@gmail.com](mailto:jojinn1709@gmail.com)
- **GitHub:** Open a private security advisory or issue on `jojin1709/squeeze` without posting real credentials.

Please include:
1. A sanitized example (never real API keys or passwords).
2. Expected vs. actual masking or behavior.

## Architecture Note
Squeeze executes 100% client-side in your browser with no backend, no external API calls, and no persistent storage of your logs or images.
