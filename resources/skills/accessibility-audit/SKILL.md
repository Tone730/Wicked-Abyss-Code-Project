---
name: accessibility-audit
description: Audit and improve web, desktop, and game interfaces for keyboard access, screen readers, contrast, motion, and inclusive interaction.
---

# Accessibility Audit

## Workflow
1. Identify platform, framework, target standard, user journeys, and any existing accessibility requirements.
2. Inspect semantic structure, accessible names, heading order, landmarks, focus order, keyboard traps, form errors, and status announcements.
3. Check text and non-text contrast, zoom/reflow, touch target size, reduced motion, captions, and non-color cues.
4. Test real keyboard-only paths and screen-reader output where tools are available. Automated scans are a starting point, not proof of conformance.
5. Fix foundational semantics and interaction behavior before cosmetic adjustments. Preserve visible focus and predictable focus restoration in dialogs.
6. Re-run checks and document each finding with impact, reproduction steps, and the exact fix.

## Quality
- Do not add ARIA when native HTML semantics already provide the needed behavior.
- Every interactive control needs an accessible name, role, state, and usable keyboard interaction.
- Never claim WCAG conformance from a single automated scan.
- Include unresolved issues and test limitations in the delivery report.
