# SubNet Shopping: security review

**Date:** 4 December 2026 · **Scope:** this repository (Next.js 16 app, Prisma/Postgres, Vercel deployment), staging at `sub-net-shopping-staging.vercel.app` probed with non-destructive requests only.
**Method:** OWASP Top 10 (2025), ASVS 5, OWASP API Security Top 10, STRIDE, plus the "secure vibecoding" checklist (fintech, e-commerce, marketplace directions). Findings were fixed where possible and covered by tests.

## Executive summary

SubNet handles accounts, orders, online payments (Monnify/Paystack), cash collected by riders and nightly payouts to supermarkets, so its main assets are money flows, account access and customer/rider personal data.

The core design is sound: every server action and API route checks the signed-in user on the server, data is scoped to the user's own records or their store, passwords use bcrypt, payments are re-verified with the provider and applied exactly once, and queries are parameterized.

The review found and **fixed** one high-risk and several medium-risk issues: sessions survived sign-out, delivery/pickup PINs could be guessed, an open redirect, an SSRF gap in the POS feed, missing security headers, unlimited sign-ups and orders, and vulnerable dependencies.

**Overall risk after fixes: Medium.** No critical issues remain known, but the app should not be considered fully secure until the remaining items below are done, chiefly two-factor sign-in for admins, bot protection, and handling payment disputes.

## Findings and fixes

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **High** | **Sign-out didn't end the session on the server.** The session cookie was a signed token valid for 14 days; signing out only deleted it in the browser, so a copied cookie kept working (ASVS V7, A07). | **Fixed:** server-side sessions (`UserSession`); sign-out, password change/reset and idle timeouts (12 h admins, 7 days others) end them. Verified: replaying a copied cookie after sign-out is refused. |
| 2 | **Medium** | **Delivery PIN could be guessed.** A rider could try all 1,000,000 PINs to mark an order delivered without handing it over (A07/A06, business logic). Pickup PINs at the counter likewise. | **Fixed:** 5 wrong PINs lock a delivery for an hour; 20 wrong pickup PINs per store in 15 minutes lock PIN entry (QR still works). Test added. |
| 3 | **Medium** | **Open redirect** via `?next=/\evil.com` (browsers treat `/\` like `//`) in the address flow and checks elsewhere (A01). | **Fixed:** one `safeRedirectPath` helper used for every user-supplied redirect. Test added. |
| 4 | **Medium** | **SSRF in the POS feed URL.** Only the hostname text was checked, so a public name resolving to an internal IP, or a redirect, could reach internal addresses (A10 API SSRF). | **Fixed:** DNS resolved and private/loopback/link-local/CGNAT ranges blocked, checked again on every redirect, 4 MB streaming cap. Tests added. |
| 5 | **Medium** | **No security headers** (no CSP, HSTS, frame protection) and `X-Powered-By` exposed (A02). | **Fixed:** CSP (self-only scripts, `frame-ancestors 'none'`, `form-action` limited to self + payment providers, `object-src 'none'`), HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` removed; preview/staging sends `X-Robots-Tag: noindex`; `robots.txt` added. Browsed with the CSP on: no violations. |
| 6 | **Medium** | **Unlimited sign-ups and orders.** Scripts could create accounts or orders without limit; each order texts the store (SMS cost) (A06, API4). | **Fixed:** 20 new accounts per network per hour; 15 orders per customer per hour. |
| 7 | **Medium** | **Vulnerable dependencies:** `npm audit` found 1 critical and 7 high-severity issues, in build tooling and nested packages (A03). | **Fixed:** safe versions pinned via `overrides` (`cross-spawn`, `effect`, nested `zod`); `npm audit` reports 0. |
| 8 | Low | Cron secret compared with `!==` (timing). | **Fixed:** constant-time comparison; fails closed when unset or under 16 characters. Test added. |
| 9 | Low | Email subject/recipient could carry line breaks into headers. | **Fixed:** stripped at the point of sending. |
| 10 | Low | A missing `SESSION_SECRET` crashed sign-in after saving changes. | **Fixed:** checked first, with a clear message. |

## Required security controls

| Control | Status | Evidence |
|---|---|---|
| Rate limiting | **PASS (partial)** | Login (5 per account, 30 per IP / 15 min), password reset (3 per account per hour), setup codes, PINs, sign-ups, orders. No limit on search or browsing, and no bot protection. |
| Input validation | **PASS** | Zod schemas on every action (`src/lib/validation.ts`); quantities, money and IDs checked on the server; prices and totals always computed on the server. |
| Password hashing | **PASS** | bcrypt cost 11 (`src/lib/password.ts`); admin script uses cost 12; dummy-hash comparison prevents user enumeration by timing. |
| Secrets management | **PASS** | Secrets come only from environment variables; `.env*` ignored; no secrets in git history or in `NEXT_PUBLIC_` variables (only the map tile URL and support email are public). |
| CORS | **PASS** | No CORS headers are set, so browsers block cross-origin reads; server actions are protected by Next.js origin checks. |
| Injection protection | **PASS** | Prisma queries and tagged `$queryRaw` only (no `Unsafe` variants); React escapes output; the single `dangerouslySetInnerHTML` renders a QR code the server generates itself. |
| Session expiry | **PASS** | 14-day absolute limit, idle timeout (12 h admin / 7 days), server-side revocation on sign-out, password change and reset; cookies `HttpOnly`, `SameSite=Lax`, `Secure` in production. |
| HTTPS | **PASS** | Vercel serves https only; HSTS and `upgrade-insecure-requests` set. |
| Security headers | **PASS** | See finding 5. CSP still allows inline scripts (needed by Next.js without nonces). |
| Dependency security | **PASS** | `npm audit`: 0 vulnerabilities; lockfile committed. No automated update process yet. |

## Strengths confirmed

- **Access control:** every server action and route handler requires a session and role; orders, addresses, deliveries, store data and staff are always looked up by the signed-in user or their store (no ID taken on trust). Merchant staff vs manager rights are checked on the server.
- **Payments:** webhooks verify HMAC signatures, then re-verify the transaction with the provider; a row lock plus `processedAt` applies each payment once; the amount and currency must match; refunds are capped at what was paid; rider cash remittances use a unique provider reference.
- **Money:** all amounts in kobo (integers); stock and wallet changes use row locks or conditional updates (tested against races).
- **Accounts:** password reset tokens are random, hashed, single-use and expire in 60 minutes; the same reset message shows whether or not an account exists; sessions rotate on sign-in.
- **Uploads:** type checked by file signature (JPG/PNG/WebP only, no SVG), 2 MB cap, random file names, served with `nosniff`.
- **Webhook and cron endpoints** fail closed without their secrets.

## Remaining risks (not fixed)

| Priority | Risk | Recommendation |
|---|---|---|
| P1 | **No two-factor sign-in for admins and store managers.** An admin can approve stores, change pricing, credit rider wallets and trigger payouts. | Add TOTP (authenticator app) for admins first, then managers. |
| P1 | **No bot protection or WAF rules** on sign-up, sign-in and checkout. | Turn on Vercel Firewall/BotID or Cloudflare Turnstile on public forms. |
| P1 | **Payment disputes and chargebacks aren't handled.** | Handle the providers' dispute events: at least alert an admin and hold the store's payout. |
| P2 | **Single-person money actions:** one admin can record a wallet credit or mark a payout paid. | Two-person approval for manual credits and payouts over a threshold (all are already logged). |
| P2 | **No identity verification (KYC)** for riders and stores beyond admin review. | Verify NIN/BVN or CAC via a licensed provider before payouts or higher cash limits. |
| P2 | **No email or phone verification** at sign-up. | Verify by email link or SMS code before first order or payout. |
| P3 | CSP allows `'unsafe-inline'` scripts. | Move to nonce-based CSP via the proxy. |
| P3 | Sign-up reveals whether an email or phone is already registered. | Acceptable trade-off for usability; rate limits slow enumeration. |
| P3 | `/api/health` shows the live commit and setup state. | Fine for staging; restrict it on production if preferred. |
| P3 | No breached-password check. | Check new passwords against Have I Been Pwned's range API. |

## Not verified

These depend on settings outside the repository:

- Database user privileges (whether the app connects as the database owner), Neon backups and point-in-time restore.
- Vercel account security (2FA, team members), deployment protection and firewall settings.
- Which secrets are marked "Sensitive" in Vercel, and key rotation.
- Monnify/Paystack dashboard settings (webhook URLs, IP allowlists, transfer OTP).

## Scorecard (after fixes)

```text
Authentication       78   bcrypt, lockouts, reset tokens, server sessions; no MFA or email verification
Authorization        85   server-side checks everywhere, scoped lookups; no two-person approval for money actions
Input Validation     85   Zod on every input; server-computed prices
API Security         80   signed webhooks, fail-closed secrets, rate limits; no bot protection
Data Protection      75   minimal client storage, no secrets client-side; no field encryption or KYC handling yet
Session Security     85   revocable, idle and absolute expiry, secure cookies
Infrastructure       70   headers, HTTPS, noindex on staging; WAF and backups not verified
Dependencies         85   0 known vulnerabilities; no automated updates
Secrets Management   85   env only, none leaked; rotation not verified
Logging & Monitoring 60   admin and security events logged in the app; no alerting
Overall              78
```

## Keeping it secure

- Run `npm audit` before each release; review `overrides` in `package.json` when upgrading `@vercel/blob` or `prisma`.
- Rotate `SESSION_SECRET`, `CRON_SECRET` and provider keys if anyone with access leaves. Rotating `SESSION_SECRET` signs everyone out.
- Re-run this review after major features, especially anything touching money or sign-in.
