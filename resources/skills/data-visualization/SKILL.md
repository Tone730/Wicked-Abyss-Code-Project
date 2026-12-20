---
name: data-visualization
description: Turn real datasets into clear, accurate charts, dashboards, maps, and interactive data stories.
---

# Data Visualization

## Workflow
1. Inspect the dataset schema, units, missing values, time zones, duplicates, and provenance before selecting a visual form.
2. Match chart type to the question: comparison, trend, distribution, relationship, composition, or geography. Avoid decorative 3D charts and misleading axes.
3. Define labels, units, scales, aggregation, filters, and uncertainty explicitly. Preserve source precision and do not fabricate missing observations.
4. Build responsive charts with keyboard-accessible controls, readable tooltips, sensible color contrast, and a text/table alternative.
5. Test empty, sparse, extreme, negative, and very large values. Check sorting, filtering, date boundaries, and responsive layout.
6. Include the transformation steps and assumptions so results can be reproduced.

## Quality
- Use color as a secondary encoding, not the only distinction. Provide labels or patterns for critical categories.
- Start bar axes at zero unless a clearly explained analytical reason requires otherwise.
- Distinguish correlation from causation and sample estimates from population facts.
- Verify totals and representative points against the original data before delivery.
