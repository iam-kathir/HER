# HER — Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- Initial skill set installed: frontend-design, javascript-pro, playwright-expert, test-master, devops-engineer, code-documenter, ui-ux-pro-max, monitoring-expert, python-pro
- CHANGELOG.md created
- Preset profiles: "Gallery Quiet", "Full Bloom", "Calm Focus" (localStorage, extensible)
- Query parameters: `?profile=` (gallery|full|calm) and `?time=` (seconds) for reproducible reviews/screenshot comparisons
- Preset selector in settings panel with dynamic option loading from localStorage
- **Enhanced Transition System (v2)**: Spring-physics settling, emotional easing curves, staggered per-particle settling
- **3 intimate transition styles for someone special**: Tender (slow, warm, gentle overshoot), Reverent (hesitant, minimal bloom), Protective (quick then careful)
- Natural Motion Engine with spring-physics hair, breathing, head/shoulder movement, jasmine attachment
- Idle states: Peaceful, Gentle Breeze, Stillness
- Transition-to-motion handover without position jumps
- New settings: transitionStyle, naturalMotion, hairMotion, breathingMotion, movementIntensity, windInfluence
- URL parameter `?transition=` for transition style selection (supports all 8 styles)
- 6 new unit tests for transition styles, motion engine, and preset persistence

### Changed
- Refactored motion system to use unified TransitionEngine + PortraitMotion
- Separated bloom factor from intensity (renderer-controlled)
- Awakening phase uses stored particle data for deterministic timing
- Formation timing matches original particle-system.js logic exactly
- Settling phase now uses spring physics with per-particle stagger and overshoot

---

## [2.0.0] - 2026-12-22

### Added
- Initial public release: HER V2 (interactive web app) + V1 (offline Python renderer)
- V2: Real-time Canvas/WebGL LED particle portrait at `http://localhost:5173`
- V1: `output/her_led_portrait_final.mp4` (1080×1920, 30 fps, 8 s, H.264)
- Blueprint builder: `tools/build_blueprint.py` → `web/assets/portrait/manifest.json` + `fields.bin`
- WebGL2 renderer with additive bloom; Canvas 2D fallback
- Export via MediaRecorder (MP4/WebM)
- Settings persisted in localStorage (`her.settings.v2`)
- Keyboard shortcuts, ARIA live status, reduced-motion support
- E2E tests with Playwright (Chrome headless), unit tests (Node --test)
- V1: 12 pytest tests (config, particles, timeline, renderer, integration, video export)
- Documentation: architecture.md, blueprint.md, limitations-and-roadmap.md, performance.md, verification.md, reference-image-handling.md
- V1 docs: v1-offline-renderer.md
- .gitignore protects: assets/source/, web/assets/portrait/, output/, .venv/, node_modules/, .work_backup/

---

## Template for future entries

### [X.Y.Z] - YYYY-MM-DD

### Added
- Feature description

### Changed
- Change description

### Fixed
- Bug fix description

### Removed
- Removed feature description

### Security
- Security improvement description