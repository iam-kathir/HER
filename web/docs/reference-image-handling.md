# Reference image handling and privacy

The design rule is absolute: **the original photograph `HER.jpeg` is never
visible in the browser and never reaches it.** The browser gets only a numeric
blueprint derived locally from the photo. This document describes the
boundary and what is verified.

## What stays local

| Artifact | Location | In web root? | In git? |
|---|---|---|---|
| Source photograph | `assets/source/HER.jpeg` | No — outside `web/` | No (`.gitignore`) |
| Numeric blueprint | `web/assets/portrait/manifest.json`, `fields.bin` | Yes, served to the local browser only | No (`.gitignore` → `web/assets/portrait/`) |
| Debug field previews | `output/v2/blueprint_debug/*.png` | No | No (`output/`) |
| Rendered outputs, reports, screenshots | `output/` | No | No (`output/`) |
| Dev dependency `node_modules/` | `web/node_modules/` | Not referenced by any page | No |

`output/` also contains V1's rendered MP4, which shows the photo-derived
portrait; keep it private as well.

## The server

`web/server.js` is a zero-dependency static file server:

- Binds `127.0.0.1` only (default `:5173`; `HOST`/`PORT` overridable, but the
  intended use is localhost).
- Serves **only** files that resolve inside `web/`. Path traversal attempts
  (`..`, encoded variants, absolute paths) resolve outside the root and get
  `403 Forbidden`.
- Read-only `GET`/`HEAD`; anything else gets `405`.
- No upload endpoint, no request logging to disk, no cookies, no auth tokens.
- Sends `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`.

Because `assets/source/` is a sibling of `web/`, no URL can map to the JPEG.

## What crosses into the browser

Only:

1. The app shell (`index.html`, `style.css`, inline SVG favicon, ES modules).
2. `assets/portrait/manifest.json` — metadata (source dims/aspect/SHA-256,
   field dims, channel offsets, region legend/counts, seed, accessory bbox,
   head pivot, `eyes.visible: false`).
3. `assets/portrait/fields.bin` — 871,080 bytes of uint8 numbers: five planar
   channels on a 408×427 grid (luminance, mask, hair, accessory, region). No
   RGB colour, no JPEG bytes, no EXIF, no thumbnail. The browser verifies the
   SHA-256 declared in the manifest before using it.

The page creates **no** `<img>`, `<picture>`, `<video>`, `<iframe>`, `<object>`
or `<embed>` elements, and sets no CSS `background-image: url(...)` to any
photo. The only canvas is the stage canvas, cleared to pure black each frame
and filled exclusively with procedural LED sprites computed from the numeric
fields.

## Runtime behaviour

- **No external requests.** No CDNs, fonts, analytics, error reporters, or
  third-party scripts. Everything is same-origin from `127.0.0.1`.
- **No uploads.** There is no file input and no form POST; `fetch` is used
  only to GET the blueprint.
- **No telemetry.** No `navigator.sendBeacon`, no WebSocket, no WebRTC.
- **Storage.** `localStorage` key `her.settings.v2` holds your slider values
  (7 numeric/string fields) and nothing else. Reset clears it.
- **Pointer input** (move/click/tap) only updates in-memory coordinates for
  the soft pointer light and ripples; it is never stored or transmitted.
- **Fullscreen** uses the Fullscreen API on `document.documentElement`.
- **Export** records the canvas with `MediaRecorder` into an in-memory Blob
  and triggers a normal browser download. Nothing is uploaded anywhere.

## What was verified (automated, real Chrome)

`web/tests/e2e/run.mjs` asserts on every run:

- Every request is same-origin on the ephemeral `127.0.0.1` test server
  (16 requests during boot; 32 total including replay/density interactions).
- No request URL ends in an image extension or contains `her.jpeg` or
  `assets/source`; no response has an `image/*` content type.
- Every response has status < 400; only expected app files are fetched.
- The DOM contains zero `<img>/<picture>/<video>/<source>/<object>/<embed>/<iframe>`
  elements, zero non-data CSS background URLs, and the string `HER.jpeg` does
  not appear in the document.
- Zero console errors or uncaught page errors throughout the run.

Screenshot review of the opening frames (`output/v2/screenshots/`) confirms
the black stage shows only LED dots, never a photo fade or crossfade.

## Honest limits

- The blueprint is **derived from the photograph**, so treat it as private:
  the luminance field plus mask/hair/region labels encode the silhouette and
  tonal structure of the subject. It is git-ignored and served only to
  localhost, but it is not "anonymous" data.
- Anything served to a browser can be saved by a user with devtools — that is
  fine here because it is your own machine and your own server. Do not expose
  `web/` on a LAN or the internet with `HOST=0.0.0.0`; the server has no
  authentication or TLS.
- The blueprint's mask/region math is a colour heuristic tuned for this
  photograph (see [blueprint.md](blueprint.md) for its limits).
