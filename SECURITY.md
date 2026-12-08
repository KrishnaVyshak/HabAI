# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through [GitHub private vulnerability reporting](https://github.com/KrishnaVyshak/HabAI/security/advisories/new). We aim to acknowledge reports within 7 days and will credit reporters who want it.

## Supported versions

HabAI is pre-release. Only the latest `main` is supported.

## Threat model (summary)

HabAI processes user-supplied floor plans and, optionally, the user's own AI-provider API keys. The design goals are:

| Asset / risk                                 | Mitigation (planned; see `docs/STATUS.md` for what is implemented)                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Floor plans** (may reveal a home's layout) | Never stored or logged. Processed in memory and discarded after the response.                                                                                                              |
| **User API keys**                            | Held in browser memory (optionally encrypted in `localStorage`). Browser-direct calls where the provider allows CORS. Otherwise a stateless proxy route that never logs headers or bodies. |
| **Hosted-demo server key**                   | Only behind strict rate limits. Never exposed to the client.                                                                                                                               |
| **Malicious uploads**                        | MIME sniffed from magic bytes, size cap (~15 MB), image/PDF only. PDFs are rasterised client-side with pdf.js.                                                                             |
| **SSRF**                                     | The server never fetches user-supplied URLs.                                                                                                                                               |
| **XSS / injection**                          | Strict CSP. AI output is validated against the `HabPlan` schema and never rendered as HTML.                                                                                                |
| **Prompt injection via plan images**         | The model can only emit schema-validated JSON. It never executes actions or produces markup.                                                                                               |
| **Supply chain**                             | Pinned versions, a lockfile, pnpm's minimum-release-age gate, and CI on every PR.                                                                                                          |

Out of scope: user accounts and cloud storage do not exist in v1.
