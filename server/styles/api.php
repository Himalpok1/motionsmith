<?php
declare(strict_types=1);
require __DIR__ . '/lib.php';

header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; sandbox");

function answer(array $data): never
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function body(): array
{
    $data = json_decode((string) file_get_contents('php://input'), true);
    return is_array($data) ? $data : refuse('Unreadable request.');
}

function text(array $data, string $key, int $most, bool $lines = false): string
{
    $value = $data[$key] ?? '';
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) refuse("Check the $key.");
    // No control characters, and none of the invisible ones that hide text
    // from the person who reviews it but not from an agent.
    $value = preg_replace('/[\x{00}-\x{08}\x{0B}-\x{1F}\x{7F}\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}-\x{206F}\x{FEFF}\x{E0000}-\x{E007F}]/u', '', str_replace("\r\n", "\n", $value));
    if (!$lines) $value = preg_replace('/\s+/u', ' ', $value);
    $value = trim($value);
    if (mb_strlen($value) > $most) refuse("Shorten the $key to $most characters.");
    return $value;
}

function github(string $url, ?array $form = null, string $token = ''): array
{
    $request = curl_init($url);
    curl_setopt_array($request, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json',
            'User-Agent: Cast-Rapid-Styles',
            ...($token ? ['Authorization: Bearer ' . $token] : []),
        ],
    ] + ($form ? [CURLOPT_POSTFIELDS => http_build_query($form)] : []));
    $reply = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $data = is_string($reply) ? json_decode($reply, true) : null;
    if ($status !== 200 || !is_array($data)) refuse('GitHub didn’t answer. Try again in a moment.', 502);
    return $data;
}

// What the app gets to see of a style.
function card(array $row, bool $full = false): array
{
    return [
        'id' => $row['id'],
        'version' => $row['version'],
        'status' => $row['status'],
        'title' => $row['title'],
        'summary' => $row['summary'],
        'author' => $row['author'],
        'images' => (int) $row['images'],
        'clip' => (bool) $row['clip'],
        'shared' => (int) ($row['decided'] ?? $row['created']),
    ] + ($full ? [
        'detail' => $row['detail'],
        'links' => json_decode($row['links'], true),
        'look' => (object) json_decode($row['look'], true),
        'sample' => $row['sample'],
    ] : []);
}

function startSignIn(): array
{
    $settings = settings();
    if (!$settings['client_id']) refuse('Sharing isn’t set up yet.', 503);
    limit('signin', $_SERVER['REMOTE_ADDR'] ?? '', 20);
    // No scope: GitHub then only tells us who it is.
    $device = github($settings['github'] . '/login/device/code', ['client_id' => $settings['client_id']]);
    if (empty($device['device_code']) || empty($device['user_code']))
        refuse('GitHub didn’t start the sign-in. Try again later.', 502);
    $id = bin2hex(random_bytes(32));
    $every = max(1, (int) ($device['interval'] ?? 5));
    $expires = time() + min(900, (int) ($device['expires_in'] ?? 900));
    query('DELETE FROM signins WHERE expires < ?', [time()]);
    query('INSERT INTO signins VALUES (?, ?, ?, ?, ?)', [hash('sha256', $id), $device['device_code'], $every, time() + $every, $expires]);
    return ['id' => $id, 'code' => $device['user_code'], 'url' => 'https://github.com/login/device', 'interval' => $every, 'expires' => $expires - time()];
}

function checkSignIn(array $data): array
{
    $id = is_string($data['id'] ?? null) ? hash('sha256', $data['id']) : '';
    $row = query('SELECT * FROM signins WHERE hash = ? AND expires > ?', [$id, time()])->fetch();
    if (!$row) return ['state' => 'expired'];
    if ($row['next'] > time()) return ['state' => 'waiting', 'interval' => $row['every']];
    $settings = settings();
    query('UPDATE signins SET next = ? WHERE hash = ?', [time() + $row['every'], $id]);
    $reply = github($settings['github'] . '/login/oauth/access_token', [
        'client_id' => $settings['client_id'],
        'device_code' => $row['device_code'],
        'grant_type' => 'urn:ietf:params:oauth:grant-type:device_code',
    ]);
    if (empty($reply['access_token'])) {
        $error = $reply['error'] ?? '';
        if ($error === 'authorization_pending') return ['state' => 'waiting', 'interval' => $row['every']];
        if ($error === 'slow_down') {
            $every = max($row['every'] + 5, (int) ($reply['interval'] ?? 0));
            query('UPDATE signins SET every = ?, next = ? WHERE hash = ?', [$every, time() + $every, $id]);
            return ['state' => 'waiting', 'interval' => $every];
        }
        query('DELETE FROM signins WHERE hash = ?', [$id]);
        return ['state' => $error === 'access_denied' ? 'denied' : 'expired'];
    }
    // Used once, to learn who this is, and then forgotten.
    $person = github($settings['github_api'] . '/user', null, $reply['access_token']);
    if (!is_int($person['id'] ?? null) || !is_string($person['login'] ?? null))
        refuse('GitHub didn’t say who you are. Try again.', 502);
    $token = bin2hex(random_bytes(32));
    together(function () use ($id, $person, $token) {
        query('DELETE FROM signins WHERE hash = ?', [$id]);
        query('INSERT INTO users (github_id, login, created) VALUES (?, ?, ?)
               ON CONFLICT(github_id) DO UPDATE SET login = excluded.login', [$person['id'], $person['login'], time()]);
        $user = query('SELECT id FROM users WHERE github_id = ?', [$person['id']])->fetchColumn();
        query('DELETE FROM sessions WHERE created < ?', [time() - SESSION_DAYS * 86400]);
        query('INSERT INTO sessions VALUES (?, ?, ?)', [hash('sha256', $token), $user, time()]);
    });
    return ['state' => 'done', 'session' => $token, 'login' => $person['login']];
}

function me(): array
{
    $user = signedIn();
    $rows = query('SELECT ' . COLUMNS . ' FROM styles JOIN users ON users.id = user_id WHERE user_id = ? ORDER BY styles.created DESC', [$user['id']])->fetchAll();
    $admin = isAdmin($user);
    return [
        'login' => $user['login'],
        'admin' => $admin,
        'waiting' => $admin ? (int) query("SELECT COUNT(*) FROM styles WHERE status = 'waiting'")->fetchColumn() : 0,
        'styles' => array_map(fn($row) => card($row) + ['source' => $row['source'], 'note' => $row['note']], $rows),
    ];
}

function picture(mixed $data): string
{
    $bytes = is_string($data) ? base64_decode($data, true) : false;
    if (!$bytes || strlen($bytes) > MAX_IMAGE_BYTES) refuse('A picture is too large.');
    $info = @getimagesizefromstring($bytes);
    if (!$info || $info[2] !== IMAGETYPE_JPEG || $info[0] > 1600 || $info[1] > 1600) refuse('A picture can’t be used.');
    $image = @imagecreatefromstring($bytes) ?: refuse('A picture can’t be read.');
    // Drawn again, so nothing but the picture itself is kept.
    ob_start();
    imagejpeg($image, null, 86);
    return (string) ob_get_clean();
}

function share(array $data): array
{
    $user = signedIn();
    limit('share', (string) $user['id'], 30);
    $source = $data['source'] ?? '';
    if (!is_string($source) || !preg_match('/^[a-f0-9-]{36}$/', $source)) refuse('Save the style first.');
    if (($data['agreed'] ?? false) !== true) refuse('Confirm that you may share this style.');
    $title = text($data, 'title', MAX_TITLE);
    if (!preg_match('/[\p{L}\p{N}]/u', $title)) refuse('Include a letter or number in the name.');
    $summary = text($data, 'summary', MAX_SUMMARY);
    $detail = text($data, 'detail', MAX_DETAIL, true);
    $sample = text($data, 'sample', 500);
    if ($summary === '' || $detail === '') refuse('Add a description and instructions.');
    $links = [];
    foreach (is_array($data['links'] ?? null) ? $data['links'] : [] as $link) {
        $parts = is_string($link) && strlen($link) <= 1000 && filter_var($link, FILTER_VALIDATE_URL) ? parse_url($link) : false;
        if (!$parts || !in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true) || isset($parts['user']) || isset($parts['pass']))
            refuse('Check the links.');
        $links[] = $link;
    }
    if (count($links) > MAX_LINKS) refuse('Share up to ' . MAX_LINKS . ' links.');
    $look = [];
    foreach (is_array($data['look'] ?? null) ? $data['look'] : [] as $name => $value) {
        if (preg_match('/^[a-zA-Z]{1,24}$/', (string) $name) && is_string($value) && strlen($value) < 512 && count($look) < 12) $look[$name] = $value;
    }
    $images = is_array($data['images'] ?? null) ? array_values($data['images']) : [];
    if (count($images) > MAX_IMAGES) refuse('Share up to ' . MAX_IMAGES . ' pictures.');
    $images = array_map(picture(...), $images);
    $clip = '';
    if (!empty($data['clip'])) {
        $clip = is_string($data['clip']) ? (string) base64_decode($data['clip'], true) : '';
        if (strlen($clip) < 100 || strlen($clip) > MAX_CLIP_BYTES || substr($clip, 4, 4) !== 'ftyp') refuse('The moving preview can’t be used.');
    }
    if (!$images && !$clip) refuse('Add a picture or a moving preview, so people can see the style.');

    $version = bin2hex(random_bytes(16));
    $folder = settings()['data'] . '/files';
    if (!is_dir($folder)) mkdir($folder, 0700, true);
    $row = ['version' => $version, 'images' => count($images), 'clip' => $clip ? 1 : 0];
    $old = null;
    try {
        foreach ($images as $i => $bytes)
            if (file_put_contents(filePath($version, $i . '.jpg'), $bytes) !== strlen($bytes)) throw new RuntimeException('Full disk');
        if ($clip && file_put_contents(filePath($version, 'clip.mp4'), $clip) !== strlen($clip)) throw new RuntimeException('Full disk');
        $id = together(function () use ($user, $source, $title, $summary, $detail, $links, $look, $sample, $row, &$old) {
            // Sending the same style again replaces what waits for review. A
            // public one stays as it is until the new one is approved.
            $old = query("SELECT * FROM styles WHERE user_id = ? AND source = ? AND status != 'public'", [$user['id'], $source])->fetch();
            if ($old) query('DELETE FROM styles WHERE id = ?', [$old['id']]);
            $waiting = query("SELECT COUNT(*) FROM styles WHERE user_id = ? AND status = 'waiting'", [$user['id']])->fetchColumn();
            if ($waiting >= MAX_WAITING) refuse('You already have ' . MAX_WAITING . ' styles waiting for review.', 429);
            $id = substr(strtr(base64_encode(random_bytes(12)), '+/', 'ab'), 0, 12);
            query(
                "INSERT INTO styles (id, user_id, source, status, version, title, summary, detail, links, look, sample, images, clip, created)
                 VALUES (?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [$id, $user['id'], $source, $row['version'], $title, $summary, $detail, json_encode($links), json_encode((object) $look), $sample, $row['images'], $row['clip'], time()]
            );
            return $id;
        });
    } catch (Throwable $e) {
        removeFiles($row);
        throw $e;
    }
    if ($old) removeFiles($old);
    return ['id' => $id];
}

function withdraw(array $data): array
{
    $user = signedIn();
    $row = findStyle(is_string($data['id'] ?? null) ? $data['id'] : '');
    if ($row['user_id'] !== $user['id']) refuse('This isn’t your style.', 403);
    query('DELETE FROM styles WHERE id = ? AND user_id = ?', [$row['id'], $user['id']]);
    removeFiles($row);
    return ['done' => true];
}

function decide(array $data): array
{
    admin();
    $row = findStyle(is_string($data['id'] ?? null) ? $data['id'] : '');
    // Approve exactly what was on the screen, never a version sent since.
    if ($row['version'] !== ($data['version'] ?? '')) refuse('This style was changed since you opened it. Look at it again.', 409);
    $approve = ($data['approve'] ?? null) === true;
    $note = text($data, 'note', 300);
    if ($approve && $row['status'] !== 'waiting') refuse('This style isn’t waiting for review.', 409);
    $old = together(function () use ($row, $approve, $note) {
        $old = null;
        if ($approve) {
            // An update keeps the address of the style it replaces.
            $old = query("SELECT * FROM styles WHERE user_id = ? AND source = ? AND status = 'public'", [$row['user_id'], $row['source']])->fetch() ?: null;
            if ($old) query('DELETE FROM styles WHERE id = ?', [$old['id']]);
        }
        $done = query(
            'UPDATE styles SET id = ?, status = ?, note = ?, decided = ? WHERE id = ? AND version = ?',
            [$old['id'] ?? $row['id'], $approve ? 'public' : 'declined', $approve ? '' : $note, time(), $row['id'], $row['version']]
        );
        if (!$done->rowCount()) refuse('This style was changed since you opened it. Look at it again.', 409);
        return $old;
    });
    if ($old) removeFiles($old);
    return ['id' => $old['id'] ?? $row['id']];
}

function leave(): array
{
    $user = signedIn();
    $rows = query('SELECT * FROM styles WHERE user_id = ?', [$user['id']])->fetchAll();
    query('DELETE FROM users WHERE id = ?', [$user['id']]);
    array_map(removeFiles(...), $rows);
    return ['done' => true];
}

$word = fn(string $key) => is_string($_GET[$key] ?? null) ? $_GET[$key] : '';
try {
    $do = $word('do');
    if (in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD'], true)) {
        if ($do === 'file') sendFile(...sharedFile($word('id'), $word('version'), $word('name')));
        if ($do === 'list') {
            $found = publicStyles(mb_substr($word('search'), 0, 100), (int) $word('page'));
            answer(['styles' => array_map(card(...), $found['styles']), 'more' => $found['more']]);
        }
        if ($do === 'style') answer(card(findStyle($word('id')), true));
        if ($do === 'me') answer(me());
        if ($do === 'queue') {
            admin();
            $rows = query('SELECT ' . COLUMNS . " FROM styles JOIN users ON users.id = user_id WHERE status = 'waiting' ORDER BY styles.created LIMIT 100")->fetchAll();
            answer(['styles' => array_map(card(...), $rows)]);
        }
    } elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
        // A web page can't send this type to another site without asking.
        if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) refuse('Unreadable request.', 415);
        if ($do === 'signin') answer(startSignIn());
        if ($do === 'check') answer(checkSignIn(body()));
        if ($do === 'signout') {
            query('DELETE FROM sessions WHERE hash = ?', [hash('sha256', $_SERVER['HTTP_X_CAST_RAPID_SESSION'] ?? '')]);
            answer(['done' => true]);
        }
        if ($do === 'share') answer(share(body()));
        if ($do === 'withdraw') answer(withdraw(body()));
        if ($do === 'decide') answer(decide(body()));
        if ($do === 'leave') answer(leave());
    }
    refuse('Unknown request.', 404);
} catch (Refusal $e) {
    http_response_code($e->getCode());
    answer(['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('Cast Rapid styles: ' . $e);
    http_response_code(500);
    answer(['error' => 'Something went wrong on castrapid.com. Try again later.']);
}
