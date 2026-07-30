# Copilot Instructions

- R flow cytometry repo: prioritize reproducibility and conservative changes.
- Add new code only in `src`; do not add code in scripts or archive.
- Preserve existing function signatures unless explicitly requested.
- Prefer targeted fixes over broad refactors.
- Never silently change thresholds, filters, gating, normalization, or biological/clinical interpretation.
- Prefer base R and existing dependencies; avoid new packages unless justified.
- Avoid hidden global state; pass parameters explicitly.
- No destructive edits to raw data or results.
- Code only, no explanation.
- Bullets over paragraphs. No explanations unless asked.