# Security Policy

## Supported versions

Security fixes are applied to the latest scaffold release. Older generated copies may not receive updates automatically; compare your installed files with the latest release before adopting a fix.

## Reporting a vulnerability

Please do not publish exploit details, credentials, tokens, or a working proof of concept in a public issue.

Use GitHub's **Report a vulnerability** flow on this repository (Security → Advisories) when private vulnerability reporting is enabled. If it is unavailable, contact the repository maintainer through their GitHub profile and request a private reporting channel.

Include the affected file/version, impact, reproduction conditions, and a suggested mitigation where possible. Do not include real secrets or personal data.

## Security boundaries

- Third-party plugins are optional dependencies and are not bundled into this repository.
- Review plugin source, permissions, hooks, MCP servers, and token usage before installing.
- Run security testing only against systems and environments you are authorized to assess.
- Never commit API keys, access tokens, private keys, `.env` files, generated run logs, or private project memory.
- The scaffold is a workflow aid, not a security certification or guarantee that generated applications are secure.