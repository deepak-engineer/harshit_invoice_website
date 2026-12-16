# GSD-STYLE.md — Optional GSD Prompt Formatting Conventions

> **Canonical Project Rules live in [AGENTS.md](AGENTS.md).**
> This file documents optional formatting conventions used inside `.agent/workflows/*.md`, `.agents/agents/*.md`, `.agents/skills/*/SKILL.md`, and `.gsd/templates/*.md`. All engineering, security, architecture, and verification rules in [AGENTS.md](AGENTS.md) take precedence.

## Workflow & Skill File Conventions

- **Workflows (`.agent/workflows/*.md`):** YAML frontmatter with `description`, XML process sections (`<role>`, `<objective>`, `<process>`), and imperative concise prose without filler.
- **Skills (`.agents/skills/*/SKILL.md`):** YAML frontmatter with `name` and `description`.
- **Task XML:** Specific file paths, explicit verification command (`<verify>`), and measurable acceptance (`<done>`).
- **Subagent Contexts:** Pass file paths rather than large inline file dumps when invoking `.agents/agents/*` subagents, and always verify empirically before claiming completion.
