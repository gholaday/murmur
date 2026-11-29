# Working on Murmur

Murmur is a self-hosted audiobook, podcast and music server with a web player and an Android app. Keep it small, simple and low-maintenance. [docs/spec](docs/spec/README.md) explains how it works and why.

## Workflow

- Use pnpm for everything: installs, scripts, filters.
- Run it locally with `pnpm dev` (http://localhost:3000). Data lives in the repo's git-ignored `data/` folder. Docker is only for the production image, not for development.
- Test data in `data/` is disposable. Change it freely, and don't ask about restoring it. Never touch the library files themselves.
- Make file changes with your editing tools, not Python or sed scripts.
- Unit tests only for key logic (parsing, ordering, timing). No integration tests and no test spam. Check changes by running the app.
- If a change doesn't show up on the Android emulator, assume Metro broke: force a reload before debugging the code.
- Never commit secrets, keys or passwords.
- Make a mockup before building a new screen or a big UI change, as an artifact in the chat (not in the repo), and a plan before a big feature.
- Keep it fast and light. It should just work, every time.
- Optional features (ad detection, music) fail on their own: if one breaks, everything else keeps working.
- Logic that the web and the app both need goes in `packages/shared`, not in two copies.
- Delete code that nothing uses, and don't export what only its own file uses.

## Commits and releases

- Commit only when asked. Release only when asked.
- To release: bump the version in `apps/server/package.json`, `addons/video/package.json` and `apps/mobile/app.json`, commit as "Release x.y.z", tag `vX.Y.Z`, and push main and the tag. `README.md` and `docker-compose.yml` use the `latest` images, so they don't change.
- The release commit's body becomes the GitHub release notes, which Settings shows as What's new. Write it in plain words.
- From 1.0, follow [Versions and upgrades](docs/spec/versions.md): within a major version the API only grows, and anything that would break an older app or need a manual step waits for the next major.

## UI

- Follow the existing designs unless told otherwise. New screens reuse the patterns, components and tokens already in the app. The design system is [docs/DESIGN.md](docs/DESIGN.md).
- Before building a screen, find the component for the job and read its doc comment. These keep going wrong:
  - Switching views (To review / Applied, Home / Shows) is text tabs: `Chips kind="tabs"` on the web, `TextTabs` in the app. Never pill chips. Pills only turn things on and off, or pick one value inside a sheet.
  - Every menu, form and dialog is a `Sheet` (or `useSheetDialog` on the web for a big one), never a hand-made modal.
  - A setting with a few choices is a row that shows its value and opens a sheet, not chips or a dropdown.
  - A count is a small grey number (`CountPill`), only where the number is worth acting on; accent only flags something new.
  - On phones, the bottom tab bar shows only on the tabs' own pages.
- Never say "NAS" in the UI. Say "server", or just "Downloaded".
- The music screens never mention the server.
- No " · " dot separators. Use a grey count, a second line, or left and right placement instead.
- On nested screens, the back arrow, the title and the action icons share one row. A long title ends in "…".
- Keep the web player and the app matching: wording, chip order, empty states and hidden tabs. A change on one goes to the other too.
- Keep UI text minimal. Cut helper text that states the obvious, and write errors that say plainly what went wrong.
- Put the same control in the same place on every screen (search and filter at the top right).
- Show actions as visible icons rather than hiding them behind a tap on the row.
- Keep things compact: put related details on one line in a smaller font rather than adding rows, and scroll long text sideways in tight spots instead of wrapping.
- Center icons in their buttons, and align icons with the text beside them.
- Numbers: a grey count only where it's worth acting on (new, waiting, to fix), never on a list you can see in full; accent flags something new. No counts inside chips, and none next to page titles.
- Settings live on You as text tabs (Playback, Appearance, Podcasts, Account, then Library, Users and Server for admins): flat rows under eyebrow labels, a choice shows its value and opens a sheet, on/off says On or Off.
- Content fades in as it loads. Use a skeleton only where it matches the real layout; no spinners for page loads.
- Motion is smooth and nothing jumps: modes like Customize fade their controls in place without reloading, and dragged rows follow the pointer while the others move aside.
- Sheets drag down to close, their backdrop fades in place, and dialogs don't close when a text-selection drag ends outside them. Ask before deleting anything the person saved.
- Toasts come in from the top.
- Keep main actions reachable: on long lists, stick them to the top.

## Scope

- No Play Store or App Store release. The APK is installed from GitHub releases.
- No iPhone app for now. The web player covers it.
- Keep the docs in step with changes: the spec, the design system, README and Getting started.
