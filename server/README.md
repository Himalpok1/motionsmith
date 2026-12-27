# Shared styles service

The small website behind **Styles → Shared**: `styles/` runs at `https://castrapid.com/styles/`. It needs PHP 8.2 or newer with `curl`, `gd`, `mbstring` and `pdo_sqlite`.

1. Create an OAuth app at <https://github.com/settings/applications/new>. Use `https://castrapid.com` for both addresses and turn on **Enable Device Flow**.
2. Make a folder called `cast-rapid-private` beside `public_html`, readable only by you. Copy `config.example.php` into it as `config.php` and fill it in.
3. Copy `styles/` into `public_html`.

`node test/api.test.mjs` runs the service on this computer with a pretend GitHub. It uses the `php` on your PATH, or the one in `CAST_RAPID_PHP`.
