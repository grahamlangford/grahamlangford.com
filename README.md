# grahamlangford.com

Source for [grahamlangford.com](https://grahamlangford.com), a blog about agentic programming:
guardrails, hooks, skills, and routines.

Built with [Astro](https://astro.build/), starting from the
[AstroPaper](https://github.com/satnaing/astro-paper) theme (MIT, see `LICENSE`), with React for the occasional interactive example. Hosted as
static files on Cloudflare.

```sh
pnpm install
pnpm dev     # http://localhost:4321
pnpm build   # type-check, build to dist/, index search
```

The repo holds itself to the guardrails the blog writes about: type-aware linting, strict
TypeScript, dead-code checks, a 7-day cooldown on new dependency releases, and audited,
SHA-pinned GitHub Actions. The list is in [`CLAUDE.md`](CLAUDE.md#guardrails).

Writing conventions for people and coding agents are in [`CLAUDE.md`](CLAUDE.md).
