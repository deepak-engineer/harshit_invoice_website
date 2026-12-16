# PROJECT_RULES.md — GSD Tooling Alignment

> **Canonical Project Rules live in [AGENTS.md](AGENTS.md).**
> `AGENTS.md` is the single source of truth for repository layout, TypeScript/PHP standards, security rules, commit discipline, and verification. Nothing in GSD workflows or templates may override or contradict [AGENTS.md](AGENTS.md).

## GSD Tooling Directories Used Alongside `AGENTS.md`

- `.agent/workflows/*.md` — Slash-command workflow prompts (`/plan`, `/execute`, `/verify`, `/debug`, etc.)
- `.agents/agents/*.md` — Antigravity subagent definitions (`gsd-planner`, `gsd-executor`, `gsd-verifier`, `gsd-researcher`, `gsd-debugger`)
- `.agents/skills/*/SKILL.md` — Antigravity agent skills loaded cleanly by the IDE
- `.gsd/templates/` & `.gsd/examples/` — Optional planning/verification templates
- `scripts/validate-all.ps1` — Validates workflow, skill, subagent, template, and script integrity

See [GSD-STYLE.md](GSD-STYLE.md) for XML/markdown formatting helpers inside GSD prompts and [AGENTS.md](AGENTS.md) for all repository rules.
