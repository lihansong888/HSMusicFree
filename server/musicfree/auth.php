<?php
// 后台登录相关的公共函数，由 admin.php 和 devices.php 引用。
declare(strict_types=1);

const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_SECONDS = 900;

function auth_write_config(array $config): void {
    $path = __DIR__ . '/admin-config.php';
    $tmp = $path . '.tmp.' . bin2hex(random_bytes(8));
    if (file_put_contents($tmp, "<?php\nreturn " . var_export($config, true) . ";\n", LOCK_EX) === false || !rename($tmp, $path)) {
        @unlink($tmp);
        throw new RuntimeException('后台配置文件不可写，请检查 musicfree 目录权限。');
    }
    if (function_exists('opcache_invalidate')) opcache_invalidate($path, true);
}

/** 读取配置。首次安装或仍在使用旧默认密码时，改为随机初始密码。 */
function auth_load_config(): array {
    $path = __DIR__ . '/admin-config.php';
    $lock = fopen(__DIR__ . '/admin-lock.php', 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) throw new RuntimeException('无法锁定后台配置，请检查目录权限。');
    try {
        clearstatcache();
        if (function_exists('opcache_invalidate')) opcache_invalidate($path, true);
        $config = is_file($path) ? require $path : [];
        if (!is_array($config)) $config = [];
        $hash = (string)($config['password_hash'] ?? '');
        if (empty($config['version'])) {
            if ($hash === '' || password_verify('admin123456', $hash)) {
                $password = bin2hex(random_bytes(8));
                // 只能在服务器文件管理器里查看；通过网页访问时没有任何输出
                if (file_put_contents(__DIR__ . '/initial-password.php', "<?php\n// 后台初始密码：{$password}\n// 登录并修改密码后，本文件会自动删除。\n", LOCK_EX) === false) {
                    throw new RuntimeException('无法写入初始密码文件，请检查 musicfree 目录权限。');
                }
                $config['password_hash'] = password_hash($password, PASSWORD_DEFAULT);
                $config['must_change'] = true;
            }
            $config['version'] = 2;
            auth_write_config($config);
        }
        return $config;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function auth_start_session(): void {
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_secure', '1');
    ini_set('session.cookie_samesite', 'Strict');
    ini_set('session.use_strict_mode', '1');
    session_start();
}

/** 修改密码后，旧会话自动失效 */
function auth_is_logged_in(array $config): bool {
    return !empty($_SESSION['musicfree_admin']) &&
        hash_equals(hash('sha256', (string)$config['password_hash']), (string)($_SESSION['password_mark'] ?? ''));
}

function auth_mark_session(array $config): void {
    $_SESSION['musicfree_admin'] = true;
    $_SESSION['password_mark'] = hash('sha256', (string)$config['password_hash']);
}

/** 校验密码，同一 IP 连续失败过多时锁定一段时间 */
function auth_check_password(string $password, array $config): void {
    $handle = fopen(__DIR__ . '/login-attempts.php', 'c+');
    if ($handle === false || !flock($handle, LOCK_EX)) throw new RuntimeException('无法记录登录状态，请检查目录权限。');
    try {
        $guard = "<?php exit; ?>\n";
        $raw = (string)stream_get_contents($handle);
        $data = json_decode(substr($raw, strlen($guard)) ?: '', true);
        if (!is_array($data)) $data = [];
        $now = time();
        $data = array_filter($data, fn($item) => ($item['last'] ?? 0) > $now - LOGIN_LOCK_SECONDS);
        $key = hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? ''));
        $failures = (int)($data[$key]['count'] ?? 0);
        if ($failures >= LOGIN_MAX_FAILURES) throw new RuntimeException('密码错误次数过多，请 15 分钟后再试。');
        $ok = password_verify($password, (string)$config['password_hash']);
        if ($ok) {
            unset($data[$key]);
        } else {
            $data[$key] = ['count' => $failures + 1, 'last' => $now];
        }
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, $guard . json_encode($data));
        if (!$ok) throw new RuntimeException('密码错误。');
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}
