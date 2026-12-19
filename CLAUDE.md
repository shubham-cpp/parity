# Working rules

- Run every tool through the Nix dev shell (`nix develop -c <command>`, or direnv). No global installs.
- Never use `rm`. Use `trash` or `gio trash`.
- Nothing local may depend on Docker or Podman. MongoDB comes from Nix.
- `packages/coverage` and `packages/carriers` are pure: no React, Nest or Mongoose imports.
- AI reads documents; tested code makes every coverage decision. `unknown` never means `not_included`.
- The server enforces every rule. The web app only displays results.
- Never commit secrets. Never push or deploy without the owner's explicit approval.
- Do not add features outside the current step.
