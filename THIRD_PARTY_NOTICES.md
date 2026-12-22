# Third-party notices

HER — A Living LED Portrait is an original, local-first application. It was
inspired by, and is documented with reference to, the following projects.
No third-party code is bundled into the shipped web app; the only npm package
is a development-time browser driver.

## Animated ASCII Portrait (design reference)

- Repository: <https://github.com/aiwithaarzoo/animated-ASCII-portrait>
- Role: referenced for the concept of a single portrait animated as a living
  particle image. The V2 browser app is a separate implementation.
- License: MIT

```text
MIT License

Copyright (c) 2026 Animated ASCII Portrait contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## playwright-core (development dependency)

- Package: `playwright-core` 1.66.1 (installed only under `web/node_modules`,
  used by the browser test suite and never served to the browser)
- License: Apache-2.0 — <https://www.apache.org/licenses/LICENSE-2.0>
- Copyright: Microsoft Corporation and Playwright contributors

## Python runtime dependencies (optional, V1 offline renderer and blueprint builder)

Installed in the local `.venv` and not redistributed with this repository:
`numpy` (BSD-3-Clause), `opencv-python-headless` (Apache-2.0),
`scipy` (BSD-3-Clause), `Pillow` (MIT-CMU), `pygame` (LGPL-2.1),
`rembg` (MIT), `onnxruntime` (MIT), `pytest` (MIT). The `u2netp` segmentation
weights downloaded by rembg carry their own license (Apache-2.0, upstream
U-2-Net); they are cached outside the repository by rembg.
