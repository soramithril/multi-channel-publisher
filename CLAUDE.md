# Multi-channel video publisher

Personal project. Planned in a Claude chat on Dec 1, 2026 ("Anonymous social media video platform"). This file is the full plan so future sessions have it.

**Status (2026-12-14):** step 1 of 5 built and tested, plus custom groups, the New accounts helper with its autofill extension, and an iOS-style redesign (light and dark). Nothing posts yet: no platform is connected. Next is step 2, YouTube and Shorts, starting with the Google Cloud walkthrough.

## What it is

- A desktop app on Jake's Windows PC. Drop in a video, tick which accounts get it, and it posts to all of them.
- Accounts: any number of YouTube, TikTok and Instagram accounts, each with an on/off switch, in groups Jake makes himself (name, colour, private or not). The first version's "Me" and "Anonymous" became the first two groups; Anonymous is private.
- Personal use only. Not for sale. The large account count is an experiment, not a plan to run 30 at once.

## Features

- **Watch folder:** Jake exports from DaVinci Resolve into a folder and the video shows up in the queue.
- **Captions:** one per platform, with saved hashtag sets per account.
- **Privacy:** strip GPS and device metadata from every file before upload. Never add a location tag to a post. Logins for the anonymous accounts stay on this PC only.
- **Scheduling:** each account has its own cadence. YouTube long-form and YouTube Shorts are separate lanes on the same channel (long-form about once a day, Shorts every 4 to 6 hours).
- **Status board:** every post shown as confirmed or failed, plus a notification to Jake's phone when one fails. No silent failures.
- **New accounts helper (built 2026-12-14):** see "New accounts" below.

## Decisions (Jake, 2026-12-04)

- **Tech stack:** Electron + TypeScript + a local SQLite file, ffmpeg for metadata stripping. Saved logins encrypted with Windows' own protection.
- **Phone notification:** ntfy (free phone app, the PC sends to a private topic). A GitHub Action was considered and dropped: it adds a token and a detour for the same buzz.
- **TikTok:** semi-manual route confirmed.
- **YouTube:** direct API upload. Private-then-flip is acceptable as a fallback, auto-scheduling preferred.
- **Build from scratch.** No existing project fits (see research).

## How each platform posts

- **YouTube and Shorts:** official YouTube Data API, `videos.insert`. One Google Cloud project, one sign-in per channel (pick the Brand Account in Google's account picker). Scheduling uses YouTube's own scheduled publish (`publishAt` with the video private until then), so the PC does not need to be on at publish time. A Short is just a vertical or square video up to 3 minutes; no special call and no `#Shorts` tag needed.
- **Instagram:** official Instagram API. Accounts must be Creator or Business. App Review is not required for accounts Jake owns; each account is added under the Meta app's roles. Instagram has no scheduling in its API, so the app publishes at the chosen time and the PC must be on then. Upload route is still open (see "Still open").
- **TikTok:** semi-manual. The app opens that account's own browser profile on TikTok Studio's upload page, opens a folder window with the cleaned file, and copies the caption. Jake drags the file in and clicks Post, or uses TikTok Studio's own scheduler (about 10 days ahead) to queue several in one sitting. Experiment for later: TikTok's "upload to inbox" API, which sends the video to the account's TikTok app as a draft to tap and post.

## Anonymous accounts

Goal: people who know Jake should not find these accounts through his email, phone number or contacts. Anonymous to viewers, not to the platforms.

- The app does NOT create accounts automatically. Automated sign-ups break every platform's terms and Jake's own "no bots" rule.
- The app's helper creates a fresh, isolated browser profile for the new account, opens the platform's sign-up page in it, and shows a checklist: a new email used for nothing else, no phone number where the platform allows it, never allow contact syncing, turn off "suggest my account to others" style settings, do not link to personal accounts.
- The app does not mask location (no built-in VPN or proxy). API uploads carry no location. What keeps accounts out of acquaintances' feeds is the contact and suggestion settings above.

## New accounts (sign-up helper)

Jake's rule: the app may do everything except click the sign-up button. Never add code that submits a form, clicks a button on a site, solves or skips a CAPTCHA or verification code, or drives a browser (no Selenium, Playwright or Puppeteer, no CDP). Platforms flag automated sign-ups, and it breaks their terms.

- **Identity** = one brand or persona (name, username, email, optional first/last name, birthday, bio). It gets one **sign-up** per platform, each with its own generated password, encrypted with Electron `safeStorage` (Windows DPAPI). Tables `identities` and `signups` in `db.ts`.
- **Add accounts** sheet: any number of rows at once, platforms ticked once for the batch, optional email pattern like `studio+{username}@gmail.com`, one birthday and bio for all.
- **Chrome profiles:** private groups give every identity its own Chrome profile (`%APPDATA%\multi-channel-publisher\profiles\identity-<id>`); other groups share `profiles\shared`. Chrome is started with `--user-data-dir`. The account made from a sign-up keeps that profile, so "Open" on the Accounts screen (and the TikTok helper later) uses it.
- **YouTube:** in a private group, step 1 is a new Google account, step 2 is Create channel. In a shared group it is only Create channel, under Jake's existing Google account (Brand Account channels).
- **Autofill extension** (`autofill-extension/`, Manifest V3): shows a "Fill from Publisher" button on Instagram, TikTok, Google and YouTube sign-up pages. Clicking it asks the app for the details of the sign-up Jake last opened, over `http://127.0.0.1:<port>` with a random key. The app writes the port and key to `autofill-extension/connection.json` at every start (gitignored). It refuses if the site doesn't match the sign-up's platform. It fills inputs and selects through the real value setter so React pages notice, skips any code/OTP field, and never clicks.
- **Installing it:** Chrome 137+ ignores `--load-extension`, so Jake loads it once per profile with chrome://extensions > Developer mode > Load unpacked. The New accounts screen shows these steps.
- **"I made it"** adds the account to Accounts with the final handle. Undo takes it back out.
- TikTok's birthday picker is custom, so the extension can't set it; the toast tells Jake the date to pick.

## Rules

- Official APIs only. No bots that log in and click Post. That breaks platform rules and gets accounts flagged.
- Keep each anonymous account's login in its own separate browser profile, never mixed with personal accounts.
- Never put API keys, tokens or passwords in this file or commit them. Use a local `.env` file that's gitignored.
- $0/month running cost is the goal.
- One Google Cloud project only. Making extra projects to multiply quota is against YouTube's developer policies.

## About Jake

- Coordinates development rather than writing code himself. Explain setup steps plainly and do the coding.
- Estimated build: 1-2 weekends. Most of the one-time work is the Google Cloud and Meta developer setup, so walk him through those step by step.

## Running and code layout

- Start it: double-click the **Publisher** shortcut on the Desktop (it runs `Start Publisher.bat` in this folder), or run `npm start` in this folder. `npm run dev` is for live editing.
- `src/main`: the app's engine. `index.ts` (window, watch folder, alerts, post creation), `db.ts` (SQLite through Node's built-in `node:sqlite`), `clean.ts` (ffmpeg metadata stripping and the read-back check).
- `src/main/signup.ts`: passwords, Chrome profiles, sign-up pages, and the local link the extension calls.
- `src/renderer/src/App.tsx` (shell, Queue, Status, Settings), `Accounts.tsx` (accounts and groups), `NewAccounts.tsx` (sign-up helper), `ui.tsx` (icons, platform tiles, switch, sheet). `styles.css` follows Windows light/dark mode. `src/shared/types.ts`: data shapes shared by both sides.
- `autofill-extension/`: the Chrome extension.
- Data lives in `%APPDATA%\multi-channel-publisher\publisher.db`. Cleaned copies default to `Videos\Publisher\Cleaned`.
- Testing: set `PUBLISHER_TEST_DIR` to a throwaway folder so a test run never touches real data. On Linux test machines it also turns on plain-text `safeStorage`, since there's no keyring.
- The database upgrades itself on start (`migrate()` in `db.ts`): adds `group_id` and `profile_dir` to accounts and creates the groups. The old `grp` column is left in place, unused.
- Needs ffmpeg and ffprobe on the PATH (already installed on the main PC).
- Not a git repository yet.

## Build order

1. App shell, accounts, watch folder, metadata stripping, status board. DONE.
2. YouTube and Shorts, with scheduling.
3. Instagram (Instagram Login, temporary web address for the file, no Facebook Page).
4. TikTok helper (opens the account's own browser profile on the upload page). The new-account helper part is DONE.
5. Phone alerts on post failures (the ntfy setting and test button already exist).

## Still open

- **Instagram route decided (Jake, 2026-12-04):** no Facebook Page, ever, and nothing linking the accounts to Jake. Use Instagram Login plus a temporary unguessable web address for the file (for example a free Cloudflare R2 bucket), deleted right after publish.
- **Meta developer login.** Creating the Meta developer app itself needs a Facebook login. That ties the Instagram accounts to the developer app in Meta's own records, not to a Page or a public profile. Jake has not yet decided which login to use for it. Raise this before step 3.

## Research findings (2026-12-04, from official docs unless noted; test each with one throwaway post)

- **YouTube private lock lifted.** Google's API revision history says that since 2 Nov 2026 uploads from unverified projects are no longer forced to private. No user reports after the change were found, so confirm with one test upload, and one scheduled test.
- **YouTube quota.** Uploads have their own allowance: 100 uploads a day per project, across all channels. More needs the audit form. 30 channels at 4 to 6 Shorts a day would exceed it.
- **Google sign-in expiry.** In "Testing" mode saved logins expire after 7 days. Use "In production" (unverified is fine for own accounts) or check the newer "Personal" type, which is locked to one Google account and may not work with Brand Account channels.
- **TikTok.** Unaudited apps: posts forced private, account must be private, 5 posting users a day. TikTok's guidelines list a tool for uploading to your own accounts as not acceptable for audit. The inbox-draft API probably works without audit (third-party reports only), with up to 10 test accounts per sandbox, 5 pending drafts a day per account, and the caption possibly ignored.
- **Instagram.** 100 API posts per 24 hours per account. Tokens last 60 days and can be refreshed. Not confirmed in the docs: that posts from an app in Development mode are public.
- **Existing projects.** Postiz (open source, official APIs) still needs your own developer apps, so it removes none of the limits, and it is a heavy Docker stack with an AGPL licence. Use it as a reference for sign-in flows only. social-auto-upload and tiktok-uploader use browser automation and cookies, which breaks the rules above. No existing desktop app does this on official APIs.
- **Paid fallback for TikTok.** Audited schedulers: Buffer (free for 3 channels, then $5 per channel a month), Post Bridge ($39 a month for 15 accounts with API).
- **Linkability.** All channels posting through one Google Cloud project or one Meta app are linked in Google's and Meta's own records, not publicly.
