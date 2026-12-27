# Security

Please report security problems privately, using **Report a vulnerability** on the repository’s Security tab. Include the version, the steps to reproduce it and what an attacker could do.

## Agent permissions

Agents can read files and run commands on your Mac. Instructions hidden in a project, a downloaded file or a web page could mislead one, so only open files you trust.

The default, **Auto**, asks about risky commands. **Full access** lets an agent run anything without asking. An agent doing something its mode allows is not a vulnerability. Getting around the mode is.

## API connections

- Keys are encrypted with Electron’s `safeStorage` and never sent back to the interface.
- A saved key is only sent to the server it was saved for. Redirects are refused.
- Keys are never sent without encryption to a public address.
- File tools stay inside the videos being edited. They can’t change original media, the conversation or saved versions.
- Commands run in a macOS sandbox that blocks writing outside those videos, except in **Full access**. The sandbox doesn’t block reading or the network.
