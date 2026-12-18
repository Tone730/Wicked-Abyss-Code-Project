---
name: ui-ux-craft
description: Design desktop interfaces and polished application flows with consistent systems, accessible interaction states, and visual QA.
---

# GUI & UI/UX Design

Use for desktop GUI, settings, editor panels, application navigation, dialogs, and product interaction design.

## Workflow
1. Map the user journey and top tasks. Identify what belongs in navigation, workspace, inspector, status area, and contextual actions.
2. Inspect existing components, tokens, icon set, typography, and platform conventions before designing new ones.
3. Establish design tokens for spacing, typography, surfaces, borders, elevation, focus, and semantic colors. Use tokens rather than scattered one-off values.
4. Design the whole state model: first-run, empty, populated, selected, hover, focus, disabled, loading, error, confirmation, and unsaved changes.
5. Prefer progressive disclosure: beginner-friendly defaults with advanced controls available without hiding core capabilities.
6. Use meaningful labels and icons. Do not use emoji as a substitute for a coherent icon set. Avoid tiny hit targets, low contrast, cramped panels, and arbitrary decoration.
7. Implement responsive/resizable behavior, keyboard shortcuts, focus management, and accessible names. Respect OS conventions where appropriate.
8. Run the app and inspect actual screenshots/browser or desktop output. Iterate on spacing, alignment, typography, hierarchy, and interaction feedback.

## Anti-slop review
Reject generic template composition, random gradients, meaningless charts, repeated card grids, oversized headings, decorative blobs, fake metrics, and inconsistent icon styles. Every visual element must support a user task or brand idea.
