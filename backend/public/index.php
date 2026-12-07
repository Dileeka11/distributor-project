<?php

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Maintenance mode
if (file_exists(__DIR__.'/../storage/framework/maintenance.php')) {
    require __DIR__.'/../storage/framework/maintenance.php';
}

// On the live server this file is reached through a rewrite in the site root's
// .htaccess: /web/kadurata-kuda/api/x -> /web/kadurata-kuda/backend/public/index.php.
// Laravel works out its base path from SCRIPT_NAME, and with the real one it
// would see the route as /web/kadurata-kuda/api/x and match nothing. Pretend the
// script sits at the site root so the route is /api/x. Locally (artisan serve)
// SCRIPT_NAME is /index.php and this does nothing.
if (isset($_SERVER['SCRIPT_NAME']) && ($pos = strpos($_SERVER['SCRIPT_NAME'], '/backend/public/')) !== false) {
    $_SERVER['SCRIPT_NAME'] = substr($_SERVER['SCRIPT_NAME'], 0, $pos).'/index.php';
    $_SERVER['PHP_SELF'] = $_SERVER['SCRIPT_NAME'];
}

require __DIR__.'/../vendor/autoload.php';

$app = require_once __DIR__.'/../bootstrap/app.php';

$kernel = $app->make(Kernel::class);

$response = $kernel->handle(
    $request = Request::capture()
)->send();

$kernel->terminate($request, $response);
