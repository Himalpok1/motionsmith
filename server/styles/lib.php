<?php
// Shared styles for Cast Rapid. People sign in with GitHub, send a style, and
// the owner approves it before anyone else can see it.
//
// Settings, the database and the pictures live outside the website's folder.
declare(strict_types=1);

const MAX_TITLE = 48;
const MAX_SUMMARY = 240;
const MAX_DETAIL = 20000;
const MAX_LINKS = 10;
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_CLIP_BYTES = 6 * 1024 * 1024;
const MAX_WAITING = 10;
const PAGE = 24;
const SESSION_DAYS = 180;

final class Refusal extends Exception {}
function refuse(string $message, int $status = 400): never
{
    throw new Refusal($message, $status);
}

function settings(): array
{
    static $settings;
    if ($settings) return $settings;
    $file = getenv('CAST_RAPID_CONFIG') ?:
        dirname($_SERVER['DOCUMENT_ROOT']) . '/cast-rapid-private/config.php';
    if (!is_file($file)) refuse('Sharing isn’t set up yet.', 503);
    return $settings = (require $file) + [
        'client_id' => '',
        'admins' => [],
        'data' => dirname($file),
        'github' => 'https://github.com',
        'github_api' => 'https://api.github.com',
    ];
}

function db(): PDO
{
    static $db;
    if ($db) return $db;
    $db = new PDO('sqlite:' . settings()['data'] . '/shared-styles.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 10,
    ]);
    $db->exec('PRAGMA foreign_keys = ON');
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 1) {
        $db->exec(<<<'SQL'
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, github_id INTEGER NOT NULL UNIQUE,
                login TEXT NOT NULL, created INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS signins (
                hash TEXT PRIMARY KEY, device_code TEXT NOT NULL,
                every INTEGER NOT NULL, next INTEGER NOT NULL, expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS styles (
                id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                source TEXT NOT NULL, status TEXT NOT NULL, version TEXT NOT NULL,
                title TEXT NOT NULL, summary TEXT NOT NULL, detail TEXT NOT NULL,
                links TEXT NOT NULL, look TEXT NOT NULL, sample TEXT NOT NULL,
                images INTEGER NOT NULL, clip INTEGER NOT NULL,
                note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL,
                decided INTEGER
            );
            CREATE INDEX IF NOT EXISTS styles_status ON styles(status, decided);
            CREATE INDEX IF NOT EXISTS styles_user ON styles(user_id, source);
            CREATE TABLE IF NOT EXISTS attempts (who TEXT NOT NULL, at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS attempts_who ON attempts(who, at);
            PRAGMA user_version = 1;
        SQL);
    }
    return $db;
}

function query(string $sql, array $values = []): PDOStatement
{
    $statement = db()->prepare($sql);
    $statement->execute($values);
    return $statement;
}

// All writes of one request happen together or not at all.
function together(callable $work): mixed
{
    db()->exec('BEGIN IMMEDIATE');
    try {
        $result = $work();
        db()->exec('COMMIT');
        return $result;
    } catch (Throwable $e) {
        db()->exec('ROLLBACK');
        throw $e;
    }
}

// Addresses are only kept as a keyed hash, for an hour.
function limit(string $what, string $who, int $most): void
{
    $key = hash_hmac('sha256', $what . "\0" . $who, secret());
    $count = together(function () use ($key) {
        query('DELETE FROM attempts WHERE at < ?', [time() - 3600]);
        query('INSERT INTO attempts VALUES (?, ?)', [$key, time()]);
        return (int) query('SELECT COUNT(*) FROM attempts WHERE who = ?', [$key])->fetchColumn();
    });
    if ($count > $most) refuse('Too many tries. Wait an hour, then try again.', 429);
}

function secret(): string
{
    $file = settings()['data'] . '/secret';
    if (!is_file($file)) {
        $made = @fopen($file, 'x');
        if ($made) {
            chmod($file, 0600);
            fwrite($made, bin2hex(random_bytes(32)));
            fclose($made);
        }
    }
    return (string) file_get_contents($file);
}

function user(): ?array
{
    static $user = false;
    if ($user !== false) return $user;
    $token = $_SERVER['HTTP_X_CAST_RAPID_SESSION'] ?? '';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) return $user = null;
    $found = query(
        'SELECT users.* FROM sessions JOIN users ON users.id = user_id
         WHERE hash = ? AND sessions.created > ?',
        [hash('sha256', $token), time() - SESSION_DAYS * 86400]
    )->fetch();
    return $user = $found ?: null;
}
function signedIn(): array
{
    return user() ?? refuse('Sign in with GitHub first.', 401);
}
function isAdmin(?array $user): bool
{
    return $user && in_array((int) $user['github_id'], settings()['admins'], true);
}
function admin(): array
{
    $user = signedIn();
    if (!isAdmin($user)) refuse('Only the owner can do that.', 403);
    return $user;
}

const COLUMNS = 'styles.*, users.login AS author';
function publicStyles(string $search, int $page): array
{
    $where = "status = 'public'";
    $values = [];
    foreach (array_slice(preg_split('/\s+/u', trim($search), -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, 6) as $word) {
        $where .= " AND (title || ' ' || summary || ' ' || login) LIKE ? ESCAPE '!'";
        $values[] = '%' . preg_replace('/[!%_]/', '!$0', ltrim($word, '#@')) . '%';
    }
    $rows = query(
        'SELECT ' . COLUMNS . " FROM styles JOIN users ON users.id = user_id
         WHERE $where ORDER BY decided DESC, styles.id LIMIT ? OFFSET ?",
        [...$values, PAGE + 1, max(0, $page) * PAGE]
    )->fetchAll();
    return ['styles' => array_slice($rows, 0, PAGE), 'more' => count($rows) > PAGE];
}

// Something waiting for review is only there for its author and the owner.
function findStyle(string $id): array
{
    $row = query(
        'SELECT ' . COLUMNS . ' FROM styles JOIN users ON users.id = user_id WHERE styles.id = ?',
        [$id]
    )->fetch();
    $user = $row && $row['status'] !== 'public' ? user() : null;
    if (!$row || ($row['status'] !== 'public' && !($user && ($user['id'] === $row['user_id'] || isAdmin($user)))))
        refuse('This style is no longer shared.', 404);
    return $row;
}

function filePath(string $version, string $name): string
{
    return settings()['data'] . '/files/' . $version . '-' . $name;
}
function removeFiles(array $row): void
{
    for ($i = 0; $i < $row['images']; $i++) @unlink(filePath($row['version'], $i . '.jpg'));
    if ($row['clip']) @unlink(filePath($row['version'], 'clip.mp4'));
}
// The name of a file someone may see, or a refusal.
function sharedFile(string $id, string $version, string $name): array
{
    $row = findStyle($id);
    $known = $row['version'] === $version && (
        ($name === 'clip.mp4' && $row['clip']) ||
        (preg_match('/^(\d)\.jpg$/', $name, $m) && (int) $m[1] < $row['images'])
    );
    $path = $known ? filePath($version, $name) : '';
    if (!$known || !is_file($path)) refuse('Missing file.', 404);
    return [$path, $row['status'] === 'public'];
}
function sendFile(string $path, bool $public): never
{
    $size = filesize($path);
    header('Content-Type: ' . (str_ends_with($path, '.mp4') ? 'video/mp4' : 'image/jpeg'));
    // Short, so a style that is taken down also leaves the caches.
    header('Cache-Control: ' . ($public ? 'public, max-age=3600' : 'private, no-store'));
    header('Accept-Ranges: bytes');
    $from = 0;
    $to = $size - 1;
    if (preg_match('/^bytes=(\d*)-(\d*)$/', $_SERVER['HTTP_RANGE'] ?? '', $m) && $m[1] . $m[2] !== '') {
        if ($m[1] === '') $from = max(0, $size - (int) $m[2]);
        else {
            $from = (int) $m[1];
            if ($m[2] !== '') $to = min($to, (int) $m[2]);
        }
        if ($from > $to) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $from-$to/$size");
    }
    header('Content-Length: ' . ($to - $from + 1));
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;
    $file = fopen($path, 'rb');
    fseek($file, $from);
    echo stream_get_contents($file, $to - $from + 1);
    exit;
}
