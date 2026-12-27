<?php
// The public pages: every shared style, and one page for each.
declare(strict_types=1);
require __DIR__ . '/lib.php';

header("Content-Security-Policy: default-src 'none'; img-src 'self'; media-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');

$e = fn(string $text) => htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$url = fn(array $s, string $name) => $e('/styles/api.php?' . http_build_query(['do' => 'file', 'id' => $s['id'], 'version' => $s['version'], 'name' => $name]));
$word = fn(string $key) => is_string($_GET[$key] ?? null) ? $_GET[$key] : '';
$style = null;
$problem = '';
$found = ['styles' => [], 'more' => false];
$search = mb_substr($word('search'), 0, 100);
$page = max(0, (int) $word('page'));
try {
    if ($word('s') !== '') $style = findStyle($word('s'));
    else $found = publicStyles($search, $page);
} catch (Refusal $refusal) {
    http_response_code($refusal->getCode());
    $problem = $refusal->getMessage();
} catch (Throwable $error) {
    error_log('Cast Rapid styles: ' . $error);
    http_response_code(500);
    $problem = 'This page isn’t available right now.';
}
$title = $style ? $style['title'] . ' by ' . $style['author'] : 'Shared styles';
$stage = function (array $s, bool $large) use ($e, $url) {
    $poster = $s['images'] ? $url($s, '0.jpg') : '';
    if ($s['clip'] && $large)
        return '<video controls loop muted playsinline preload="metadata"' . ($poster ? " poster=\"$poster\"" : '') . ' src="' . $url($s, 'clip.mp4') . '"></video>';
    if ($poster) return "<img src=\"$poster\" alt=\"\" loading=\"lazy\">";
    return '<video muted playsinline preload="metadata" src="' . $url($s, 'clip.mp4') . '#t=0.1"></video>';
};
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $e($title) ?> · Cast Rapid</title>
<meta name="description" content="<?= $e($style ? $style['summary'] : 'Video styles that people made with Cast Rapid and shared for anyone to use.') ?>">
<?php if ($style && $style['images']): ?>
<meta property="og:title" content="<?= $e($title) ?>">
<meta property="og:image" content="https://castrapid.com<?= $url($style, '0.jpg') ?>">
<?php endif ?>
<link rel="stylesheet" href="/styles/styles.css">
<link rel="icon" href="/favicon.ico">
</head>
<body>
<header><a class="brand" href="/">Cast Rapid</a><nav><a href="/styles/">Shared styles</a></nav></header>
<main>
<?php if ($problem): ?>
<h1><?= $e($problem) ?></h1>
<p><a href="/styles/">See all shared styles</a></p>
<?php elseif ($style): ?>
<article>
<div class="stage"><?= $stage($style, true) ?></div>
<h1><?= $e($style['title']) ?></h1>
<p class="by">Shared by <a rel="nofollow ugc" href="https://github.com/<?= rawurlencode($style['author']) ?>"><?= $e($style['author']) ?></a></p>
<p class="lead"><?= $e($style['summary']) ?></p>
<p class="use">To use it, open Cast Rapid, go to <b>Styles → Shared</b> and search for “<?= $e($style['title']) ?>”. <a href="/">Get Cast Rapid</a></p>
<?php if ($style['images'] > 1): ?>
<div class="pictures"><?php for ($i = 1; $i < $style['images']; $i++): ?><img src="<?= $url($style, $i . '.jpg') ?>" alt="" loading="lazy"><?php endfor ?></div>
<?php endif ?>
<h2>Instructions</h2>
<pre><?= $e($style['detail']) ?></pre>
<?php if ($links = json_decode($style['links'], true)): ?>
<h2>References</h2>
<ul><?php foreach ($links as $link): ?><li><a rel="nofollow ugc noopener" href="<?= $e($link) ?>"><?= $e($link) ?></a></li><?php endforeach ?></ul>
<?php endif ?>
</article>
<?php else: ?>
<h1>Shared styles</h1>
<p class="lead">Made by people with Cast Rapid, for anyone to use and change.</p>
<form action="/styles/"><input type="search" name="search" value="<?= $e($search) ?>" placeholder="Search shared styles" aria-label="Search shared styles"><button>Search</button></form>
<?php if (!$found['styles']): ?>
<p><?= $search !== '' ? 'No shared styles match that.' : 'Nothing here yet.' ?></p>
<?php endif ?>
<div class="grid"><?php foreach ($found['styles'] as $s): ?>
<a class="card" href="/styles/<?= $e($s['id']) ?>"><?= $stage($s, false) ?><b><?= $e($s['title']) ?></b><small><?= $e($s['author']) ?></small><span><?= $e($s['summary']) ?></span></a>
<?php endforeach ?></div>
<p class="pages">
<?php if ($page): ?><a href="/styles/?<?= $e(http_build_query(['search' => $search, 'page' => $page - 1])) ?>">Newer</a><?php endif ?>
<?php if ($found['more']): ?><a href="/styles/?<?= $e(http_build_query(['search' => $search, 'page' => $page + 1])) ?>">Older</a><?php endif ?>
</p>
<?php endif ?>
</main>
<footer>
<h2>About sharing</h2>
<p>Every style is checked before it appears. If you share one, castrapid.com keeps your GitHub name and number, the style and its pictures. It never gets your GitHub password, email or repositories. Your network address is kept for up to an hour, scrambled, to stop abuse. You can take a style back, or delete your account and everything in it, in the app under <b>Styles → Shared</b>.</p>
<p>Is something here yours, or not right? <a href="https://github.com/Himalpok1/motionsmith/issues">Tell us</a>. The code of this page is <a href="https://github.com/Himalpok1/motionsmith/tree/main/server">free software</a>.</p>
</footer>
</body>
</html>
