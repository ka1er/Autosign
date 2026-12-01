# Autosign Agent Notes

## Project Scope

This repository maintains the Autosign Tampermonkey userscript for PMS electronic signature workflows.

Keep the repository focused on source code, user-facing documentation, release notes, and project maintenance notes. Do not commit real business documents, screenshots with private data, account information, cookies, tokens, exported logs, browser cache, videos, or local-only test data.

## Local Codex Memory

`AGENTS.md` is the operating memory and rulebook for AI agents (Codex, Claude Code, etc.) on this project. It is checked into the repository root so AI tools automatically pick up project conventions when working in the repo.

## Core Files

Keep these source filenames stable:

- `autoSign.js`
- `README.md`
- `CHANGELOG.md`

The real script version is the `@version` value in the userscript header of `autoSign.js`.

## Change Principles

- Prefer the existing script structure and local helper functions.
- Keep changes scoped to the current issue; avoid unrelated refactors.
- Before changing automation flow, consider all affected pages: todo page, batch signature page, and signature page.
- Be especially careful with run/stop state, cross-page state sync, popup handling, timed refresh, batch selection, and file switching.
- Do not reintroduce a page execution lock that blocks normal handoff between PMS pages.
- Do not clear all page timeouts globally; avoid interfering with PMS page timers.
- Do not use real business data in examples or tests.

## Target Platform

- **Desktop-only (Edge/Chrome intranet PMS pages)**: Do NOT design or optimize for mobile phone viewports (390px); only keep narrow desktop browser window usability (≥ 760px) and avoid host-page CSS pollution. This project-level constraint overrides any global default that asks for mobile layouts.

## Versioning

- Maintain a single long-lived branch `main` (do NOT create or maintain `beta` or `beta/<version>` branches).
- Preserve stable builds via GitHub Releases (`Latest`) and immutable version tags rather than a second branch.
- Publish untested or newly adjusted workflow logic as `vX.Y.Z-beta.N` GitHub `Pre-release` directly from `main` (keeping `Latest` pointed at the previous stable release).
- When a beta becomes stable, remove `-beta.N`, update `CHANGELOG.md`, and publish the normal formal release (`Latest`) from `main`.
- Small fixes found during the same beta testing phase stay under `## [Unreleased]` without bumping `@version` until the user explicitly confirms a release.
- Beta releases do not need a feature introduction image.
- Formal recommended releases should include clear, user-facing release notes.
- Write `CHANGELOG.md` in plain user language. Avoid overly technical descriptions unless they help troubleshooting.

## Release Assets

Release assets should include separate files:

- `autoSign.js`
- `README.md`
- `CHANGELOG.md`

Do not publish only a zip archive. Do not commit generated release copies back into the source tree unless the user explicitly asks.

## Guide Images

Formal recommended releases must include a Chinese feature and usage guide image, and `README.md` must link to the current formal version's guide image.

Guide image requirements:

- Generate with img2.0.
- Keep the visual style and layout consistent with the previous formal guide image unless the user explicitly asks for a redesign.
- Explain installation, update, running, settings, common issues, and version changes for both new and existing users.
- Do not include real accounts, business files, internal URLs, cookies, tokens, or sensitive screenshots.
- Beta versions do not require a guide image.
- After publishing a formal release, upload the guide image to that release with a versioned filename such as `autosign-v1.1.9-guide.png`, then update the README homepage image link to the same version.

## Git Workflow

- Maintain a single long-lived branch `main`; always run `git fetch origin` and align with `origin/main` before starting edits.
- Do NOT create long-lived `beta`, `dev`, or versioned branches (`beta/1.2.0`). Short-lived `feat/*` or `fix/*` branches may be used if needed and deleted immediately after merging into `main`.
- Do not delete, reset, overwrite, or revert user changes without explicit confirmation.
- Before publishing, confirm the local branch and `origin/main` state are understood.

