<?php
declare(strict_types=1);
require __DIR__ . '/auth.php';
auth_start_session();

$base = __DIR__;
$apiDir = $base . '/api';
$uploadDir = $base . '/uploads';
if (!is_dir($apiDir)) mkdir($apiDir, 0755, true);
if (!is_dir($uploadDir)) mkdir($uploadDir, 0755, true);

// 补齐首次部署缺少的默认配置，已有文件不覆盖
foreach (glob($base . '/defaults/*.json') ?: [] as $default) {
    $target = $apiDir . '/' . basename($default);
    if (!is_file($target)) copy($default, $target);
}
try {
    $config = auth_load_config();
} catch (Throwable $error) {
    http_response_code(500);
    exit($error->getMessage());
}

function write_file_atomic(string $path, string $contents): void {
    $temporaryPath = $path . '.tmp.' . bin2hex(random_bytes(8));
    if (file_put_contents($temporaryPath, $contents, LOCK_EX) === false) {
        throw new RuntimeException('无法写入临时文件，请检查目录权限。');
    }
    if (!rename($temporaryPath, $path)) {
        @unlink($temporaryPath);
        throw new RuntimeException('无法替换目标文件，请检查目录权限。');
    }
}
function h($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
function read_json_file(string $path, array $fallback): array {
    if (!is_file($path)) return $fallback;
    $data = json_decode((string)file_get_contents($path), true);
    return is_array($data) ? $data : $fallback;
}
function read_devices(string $path): array {
    if (!is_file($path)) return [];
    $data = json_decode((string)file_get_contents($path), true);
    if (!is_array($data) || !is_array($data['devices'] ?? null)) throw new RuntimeException('设备记录文件损坏，请检查 api/.devices.json。');
    return $data['devices'];
}
function write_json_file(string $path, array $data): void {
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    if ($json === false) {
        throw new RuntimeException('生成 JSON 失败。');
    }
    write_file_atomic($path, $json . "\n");
}
function csrf_check(): void {
    if (!isset($_POST['csrf'], $_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], (string)$_POST['csrf'])) {
        throw new RuntimeException('页面已过期，请刷新后重试。');
    }
}

$loggedIn = auth_is_logged_in($config);
$message = '';
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if (($_POST['action'] ?? '') === 'login') {
            auth_check_password((string)($_POST['password'] ?? ''), $config);
            session_regenerate_id(true);
            auth_mark_session($config);
            $_SESSION['csrf'] = bin2hex(random_bytes(24));
            $loggedIn = true;
            $message = '登录成功。';
        } elseif (($_POST['action'] ?? '') === 'logout') {
            csrf_check();
            $_SESSION = [];
            session_destroy();
            header('Location: admin.php');
            exit;
        } else {
            if (!$loggedIn) throw new RuntimeException('请先登录。');
            csrf_check();
            $action = (string)($_POST['action'] ?? '');

            if (!empty($config['must_change']) && $action !== 'change_password') {
                throw new RuntimeException('请先修改初始密码。');
            }

            if ($action === 'approve_all_devices') {
                $lock = fopen($apiDir . '/.devices.lock', 'c');
                if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('设备列表正忙，请稍后重试。');
                try {
                    $all = read_devices($apiDir . '/.devices.json');
                    $count = 0;
                    foreach ($all as $id => $record) {
                        if (($record['status'] ?? '') === 'approved') continue;
                        // 记住开通前的状态，供“关闭一键开通”恢复
                        $all[$id]['status_before_bulk'] = ($record['status'] ?? '') === 'disabled' ? 'disabled' : 'pending';
                        $all[$id]['status'] = 'approved';
                        $all[$id]['updated_at'] = gmdate('c');
                        $count++;
                    }
                    if ($count > 0) write_json_file($apiDir . '/.devices.json', ['devices' => $all]);
                    $message = $count > 0 ? '已开通 ' . $count . ' 台设备。' : '没有需要开通的设备。';
                } finally {
                    flock($lock, LOCK_UN);
                    fclose($lock);
                }
            } elseif ($action === 'restore_all_devices') {
                $lock = fopen($apiDir . '/.devices.lock', 'c');
                if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('设备列表正忙，请稍后重试。');
                try {
                    $all = read_devices($apiDir . '/.devices.json');
                    $count = 0;
                    foreach ($all as $id => $record) {
                        if (!isset($record['status_before_bulk'])) continue;
                        $all[$id]['status'] = $record['status_before_bulk'];
                        $all[$id]['updated_at'] = gmdate('c');
                        unset($all[$id]['status_before_bulk']);
                        $count++;
                    }
                    if ($count > 0) write_json_file($apiDir . '/.devices.json', ['devices' => $all]);
                    $message = $count > 0 ? '已关闭一键开通，' . $count . ' 台设备恢复原来的状态。' : '没有可以恢复的设备。';
                } finally {
                    flock($lock, LOCK_UN);
                    fclose($lock);
                }
            } elseif ($action === 'set_device_status' || $action === 'delete_device' || $action === 'save_device_remark') {
                $deviceId = (string)($_POST['device_id'] ?? '');
                if (!preg_match('/^HS-[a-f0-9]{32}$/', $deviceId)) throw new RuntimeException('设备编号无效。');
                $lock = fopen($apiDir . '/.devices.lock', 'c');
                if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('设备列表正忙，请稍后重试。');
                try {
                    $all = read_devices($apiDir . '/.devices.json');
                    if (!isset($all[$deviceId])) throw new RuntimeException('找不到这台设备，请刷新页面。');
                    if ($action === 'save_device_remark') {
                        $remark = trim((string)($_POST['remark'] ?? ''));
                        if (!preg_match('/^.{0,50}$/u', $remark)) throw new RuntimeException('备注最多 50 个字，且不能换行。');
                        $all[$deviceId]['remark'] = $remark;
                        $message = '备注已保存。';
                    } elseif ($action === 'delete_device') {
                        unset($all[$deviceId]);
                        $message = '设备记录已删除。';
                    } else {
                        $enable = isset($_POST['device_enabled']);
                        $all[$deviceId]['status'] = $enable ? 'approved' : 'disabled';
                        // 单独设置过的设备，以这次设置为准，不再参与恢复
                        unset($all[$deviceId]['status_before_bulk']);
                        $all[$deviceId]['updated_at'] = gmdate('c');
                        $message = $enable ? '已开放该设备使用。' : '已锁定该设备。';
                    }
                    write_json_file($apiDir . '/.devices.json', ['devices' => $all]);
                } finally {
                    flock($lock, LOCK_UN);
                    fclose($lock);
                }
            } elseif ($action === 'save_plugins') {
                $raw = (string)($_POST['plugins_json'] ?? '');
                $data = json_decode($raw, true);
                if (!is_array($data) || !isset($data['plugins']) || !is_array($data['plugins'])) {
                    throw new RuntimeException('JSON 格式错误，或缺少 plugins 数组。');
                }
                foreach ($data['plugins'] as $index => $plugin) {
                    if (!is_array($plugin) || empty($plugin['name']) || empty($plugin['url']) ||
                        !filter_var($plugin['url'], FILTER_VALIDATE_URL) ||
                        !preg_match('/^https?:\/\//i', $plugin['url'])) {
                        throw new RuntimeException('第 ' . ($index + 1) . ' 个插件缺少有效名称或 HTTP(S) URL。');
                    }
                }
                // 保存原始 JSON 文本，保留用户的字段和格式。
                json_decode($raw);
                if (json_last_error() !== JSON_ERROR_NONE) throw new RuntimeException('JSON 格式错误：' . json_last_error_msg());
                write_file_atomic($apiDir . '/plugins.json', rtrim($raw) . "\n");
                $message = '音乐插件配置已保存。';
            } elseif ($action === 'save_about') {
                $raw = (string)($_POST['about_json'] ?? '');
                $data = json_decode($raw, true);
                if (!is_array($data) || !isset($data['header']) || !is_array($data['header']) ||
                    !isset($data['body']) || !is_array($data['body'])) {
                    throw new RuntimeException('关于页面 JSON 格式错误，必须包含 header 对象和 body 数组。');
                }
                if (isset($data['enabled']) && !is_bool($data['enabled'])) {
                    throw new RuntimeException('enabled 必须是 true 或 false。');
                }
                $validUrl = function($url) {
                    return is_string($url) && filter_var($url, FILTER_VALIDATE_URL) && preg_match('~^https?://~i', $url);
                };
                $saveAboutImage = function($file, $prefix) use ($uploadDir) {
                    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) return null;
                    if (($file['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK) throw new RuntimeException('关于页面图片上传失败。');
                    if (($file['size'] ?? 0) > 5 * 1024 * 1024) throw new RuntimeException('关于页面单张图片不能超过 5 MB。');
                    $imageInfo = @getimagesize($file['tmp_name']);
                    if (!$imageInfo || !in_array($imageInfo['mime'] ?? '', ['image/jpeg','image/png','image/webp','image/gif'], true)) throw new RuntimeException('关于页面图片仅支持 JPG、PNG、WEBP 或 GIF。');
                    $extension = ['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif'][$imageInfo['mime']];
                    $filename = $prefix . '-' . bin2hex(random_bytes(8)) . '.' . $extension;
                    if (!move_uploaded_file($file['tmp_name'], $uploadDir . '/' . $filename)) throw new RuntimeException('图片保存失败，请检查 uploads 目录权限。');
                    $host = strtolower((string)parse_url('https://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST));
                    if ($host === '') throw new RuntimeException('无法识别当前网站域名。');
                    return 'https://' . $host . '/musicfree/uploads/' . rawurlencode($filename);
                };
                $avatarUpload = $saveAboutImage($_FILES['about_avatar_image'] ?? null, 'about-avatar');
                if ($avatarUpload !== null) $data['header']['avatar'] = $avatarUpload;
                if (!empty($data['header']['avatar']) && !$validUrl($data['header']['avatar'])) {
                    throw new RuntimeException('头像必须填写有效的 HTTP(S) 图片地址。');
                }
                if (isset($data['header']['contacts'])) {
                    if (!is_array($data['header']['contacts'])) throw new RuntimeException('header.contacts 必须是数组。');
                    $contacts = [];
                    foreach ($data['header']['contacts'] as $i => $contact) {
                        if (!is_array($contact)) {
                            throw new RuntimeException('第 ' . ($i + 1) . ' 个联系信息格式无效。');
                        }
                        $label = trim((string)($contact['label'] ?? ''));
                        $value = trim((string)($contact['value'] ?? ''));
                        // 忽略编辑器中未填写的空白行，避免空模板阻止保存。
                        if ($label === '' && $value === '') continue;
                        if ($label === '' || $value === '') {
                            throw new RuntimeException('第 ' . ($i + 1) . ' 个联系信息请同时填写 label 和 value。');
                        }
                        if (!empty($contact['url']) && !$validUrl($contact['url'])) {
                            throw new RuntimeException('第 ' . ($i + 1) . ' 个联系信息的网址无效。');
                        }
                        $contact['label'] = $label;
                        $contact['value'] = $value;
                        $contacts[] = $contact;
                    }
                    $data['header']['contacts'] = $contacts;
                }
                $allowedTypes = ['heading', 'text', 'link', 'image', 'divider'];
                foreach ($data['body'] as $i => $block) {
                    if (!is_array($block) || !in_array(($block['type'] ?? ''), $allowedTypes, true)) {
                        throw new RuntimeException('正文第 ' . ($i + 1) . ' 项类型无效。支持 heading、text、link、image、divider。');
                    }
                    if (in_array($block['type'], ['heading', 'text'], true) && !isset($block['text'])) {
                        throw new RuntimeException('正文第 ' . ($i + 1) . ' 项缺少 text。');
                    }
                    if ($block['type'] === 'link' && (empty($block['label']) || !$validUrl($block['url'] ?? null))) {
                        throw new RuntimeException('正文第 ' . ($i + 1) . ' 项链接需要 label 和有效 HTTP(S) url。');
                    }
                    if ($block['type'] === 'image') {
                        $file = $_FILES['about_block_image'] ?? null;
                        $blockUpload = null;
                        if (is_array($file) && isset($file['error'][$i]) && $file['error'][$i] !== UPLOAD_ERR_NO_FILE) {
                            $blockUpload = ['name'=>$file['name'][$i] ?? '', 'type'=>$file['type'][$i] ?? '', 'tmp_name'=>$file['tmp_name'][$i] ?? '', 'error'=>$file['error'][$i], 'size'=>$file['size'][$i] ?? 0];
                        }
                        $uploadedUrl = $saveAboutImage($blockUpload, 'about-content');
                        if ($uploadedUrl !== null) $data['body'][$i]['url'] = $uploadedUrl;
                        if (!$validUrl($data['body'][$i]['url'] ?? null)) throw new RuntimeException('正文第 ' . ($i + 1) . ' 项图片请上传图片或填写有效 HTTP(S) 图片地址。');
                    }
                }
                write_file_atomic($apiDir . '/about.json', json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR) . "\n");
                $message = '关于页面配置已保存。APP 下次打开关于页面时会读取新内容。';
            } elseif ($action === 'save_announcement') {
                $announcementTitle = trim((string)($_POST['announcement_title'] ?? ''));
                $announcementContent = trim((string)($_POST['announcement_content'] ?? ''));
                if (isset($_POST['announcement_enabled']) && ($announcementTitle === '' || $announcementContent === '')) {
                    throw new RuntimeException('发布公告前，请填写公告标题和正文。');
                }
                $imageUrl = trim((string)($_POST['announcement_image_url'] ?? ''));
                if (!empty($_FILES['announcement_image']['name'])) {
                    $upload = $_FILES['announcement_image'];
                    if (($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                        throw new RuntimeException('公告图片上传失败。');
                    }
                    if (($upload['size'] ?? 0) > 5 * 1024 * 1024) {
                        throw new RuntimeException('公告图片不能超过 5 MB。');
                    }
                    $imageInfo = @getimagesize($upload['tmp_name']);
                    if (!$imageInfo || !in_array($imageInfo['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true)) {
                        throw new RuntimeException('公告图片仅支持 JPG、PNG、WEBP 或 GIF。');
                    }
                    $extension = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'][$imageInfo['mime']];
                    $filename = 'announcement-' . bin2hex(random_bytes(8)) . '.' . $extension;
                    if (!move_uploaded_file($upload['tmp_name'], $uploadDir . '/' . $filename)) {
                        throw new RuntimeException('无法保存公告图片，请检查 uploads 目录权限。');
                    }
                    $host = strtolower((string)parse_url('https://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST));
                    if ($host === '') throw new RuntimeException('无法识别当前网站域名。');
                    $imageUrl = 'https://' . $host . '/musicfree/uploads/' . rawurlencode($filename);
                }
                if ($imageUrl !== '' && (!filter_var($imageUrl, FILTER_VALIDATE_URL) || !preg_match('/^https?:\\/\\//i', $imageUrl))) {
                    throw new RuntimeException('公告图片地址必须是有效的 HTTP(S) 地址。');
                }
                $buttons = [];
                $names = $_POST['button_name'] ?? [];
                $urls = $_POST['button_url'] ?? [];
                $shows = $_POST['button_show'] ?? [];
                $orders = $_POST['button_order'] ?? [];
                foreach ($names as $i => $name) {
                    $name = trim((string)$name);
                    $url = trim((string)($urls[$i] ?? ''));
                    if ($name === '' && $url === '') continue;
                    if ($name === '' || !filter_var($url, FILTER_VALIDATE_URL) || !preg_match('/^https?:\/\//i', $url)) {
                        throw new RuntimeException('公告按钮名称或网址无效，请检查第 ' . ($i + 1) . ' 行。');
                    }
                    $buttons[] = [
                        'name' => $name,
                        'url' => $url,
                        'show' => isset($shows[$i]),
                        'order' => (int)($orders[$i] ?? $i),
                    ];
                }
                write_json_file($apiDir . '/announcement.json', [
                    'enabled' => isset($_POST['announcement_enabled']),
                    'title' => $announcementTitle,
                    'content' => $announcementContent,
                    'image_url' => $imageUrl,
                    'buttons' => $buttons,
                ]);
                $message = '公告设置已保存。';
            } elseif ($action === 'save_update') {
                $old = read_json_file($apiDir . '/version.json', ['version' => '0.6.2', 'changeLog' => [], 'download' => []]);
                $version = trim((string)($_POST['version'] ?? ''));
                if (!preg_match('/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/', $version)) {
                    throw new RuntimeException('版本号格式无效，请使用 1.2.3 或 1.2.3-beta.1。');
                }
                $download = ($version === (string)($old['version'] ?? '')) ? ($old['download'] ?? []) : [];
                if (!empty($_FILES['apk']['name'])) {
                    $ext = strtolower(pathinfo($_FILES['apk']['name'], PATHINFO_EXTENSION));
                    if ($ext !== 'apk' || ($_FILES['apk']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                        throw new RuntimeException('APK 上传失败，请选择有效的 .apk 文件。');
                    }
                    $safeVersion = preg_replace('/[^0-9A-Za-z._-]/', '_', $version);
                    $filename = 'hansong-music-' . $safeVersion . '.apk';
                    $requestHost = (string)($_SERVER['HTTP_HOST'] ?? '');
                    $serverHost = strtolower((string)parse_url('https://' . $requestHost, PHP_URL_HOST));
                    if ($serverHost === '' ||
                        (!filter_var($serverHost, FILTER_VALIDATE_IP) &&
                         !filter_var($serverHost, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME))) {
                        throw new RuntimeException('无法识别当前网站域名，请检查服务器 Host 配置。');
                    }
                    if (!move_uploaded_file($_FILES['apk']['tmp_name'], $uploadDir . '/' . $filename)) {
                        throw new RuntimeException('无法保存 APK，请检查 uploads 目录权限。');
                    }
                    $download = ['https://' . $serverHost . '/musicfree/uploads/' . rawurlencode($filename)];
                }
                $published = isset($_POST['update_published']);
                if ($published && empty($download)) throw new RuntimeException('发布更新前，请先上传 APK。');
                $changeLog = preg_split('/\r\n|\r|\n/', trim((string)($_POST['change_log'] ?? '')));
                $changeLog = array_values(array_filter(array_map('trim', $changeLog), fn($line) => $line !== ''));
                write_json_file($apiDir . '/version.json', [
                    'published' => $published,
                    'version' => $version,
                    'changeLog' => $changeLog,
                    'download' => $download,
                ]);
                $message = $published ? '软件更新已发布。' : '软件更新已撤回。';
            } elseif ($action === 'change_password') {
                $oldPassword = (string)($_POST['old_password'] ?? '');
                $newPassword = (string)($_POST['new_password'] ?? '');
                if (!password_verify($oldPassword, $config['password_hash'])) throw new RuntimeException('当前密码不正确。');
                if (strlen($newPassword) < 8) throw new RuntimeException('新密码至少需要 8 位。');
                if ($newPassword === $oldPassword || $newPassword === 'admin123456') {
                    throw new RuntimeException('请设置一个不同于初始密码和旧默认密码的新密码。');
                }
                $config['password_hash'] = password_hash($newPassword, PASSWORD_DEFAULT);
                $config['must_change'] = false;
                auth_write_config($config);
                session_regenerate_id(true);
                auth_mark_session($config);
                @unlink($base . '/initial-password.php');
                $message = '后台密码已修改，请记住新密码。';
            } else {
                throw new RuntimeException('未知操作。');
            }
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

if ($loggedIn && empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24));
$csrf = $_SESSION['csrf'] ?? '';
$pluginsRaw = is_file($apiDir . '/plugins.json') ? (string)file_get_contents($apiDir . '/plugins.json') : "{\n    \"desc\": \"0.2.0\",\n    \"plugins\": []\n}";
$announcement = read_json_file($apiDir . '/announcement.json', ['enabled' => false, 'title' => '', 'content' => '', 'image_url' => '', 'buttons' => []]);
$aboutRaw = is_file($apiDir . '/about.json') ? (string)file_get_contents($apiDir . '/about.json') : '{"enabled":false,"header":{"avatar":"","name":"","contacts":[]},"body":[]}';
$aboutData = json_decode($aboutRaw, true);
if (!is_array($aboutData)) $aboutData = ['enabled'=>false, 'header'=>['avatar'=>'','name'=>'','contacts'=>[]], 'body'=>[]];
$aboutData['header'] = is_array($aboutData['header'] ?? null) ? $aboutData['header'] : [];
$aboutData['header']['contacts'] = is_array($aboutData['header']['contacts'] ?? null) ? $aboutData['header']['contacts'] : [];
$aboutData['body'] = is_array($aboutData['body'] ?? null) ? $aboutData['body'] : [];
$update = read_json_file($apiDir . '/version.json', ['published' => false, 'version' => '0.6.2', 'changeLog' => [], 'download' => []]);
$devices = [];
try {
    $devices = read_devices($apiDir . '/.devices.json');
} catch (RuntimeException $e) {
    $error = $e->getMessage();
}
uasort($devices, fn($a, $b) => strcmp((string)($b['last_seen'] ?? ''), (string)($a['last_seen'] ?? '')));
?>
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>寒松音乐管理后台</title>
<style>
:root{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#20242b;background:#f3f5f8}
*{box-sizing:border-box}body{margin:0;padding:24px}.wrap{max-width:980px;margin:auto}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px}h1{font-size:24px;margin:0}h2{font-size:19px;margin:0 0 16px}.card{background:#fff;border:1px solid #e4e8ee;border-radius:14px;padding:22px;margin:16px 0;box-shadow:0 3px 14px #15223808}.hint{color:#6c7583;font-size:13px;line-height:1.7}.field{margin:14px 0}label{display:block;font-weight:600;margin-bottom:7px}input[type=text],input[type=password],input[type=file],textarea{width:100%;padding:11px 12px;border:1px solid #ccd3dd;border-radius:8px;font:inherit;background:#fff}textarea{min-height:120px;resize:vertical;font-family:ui-monospace,Consolas,monospace}button,.btn{border:0;border-radius:8px;padding:10px 16px;background:#2563eb;color:white;font:inherit;cursor:pointer}button.secondary{background:#e9edf3;color:#263244}button.danger{background:#b42318}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.notice{padding:12px 14px;border-radius:8px;background:#eaf7ef;color:#17643a;margin:12px 0}.error{background:#fff0ef;color:#a32318}.check{display:flex;align-items:center;gap:9px;font-weight:500}.check input{width:18px;height:18px}.button-row{display:grid;grid-template-columns:1fr 2fr 80px 80px auto;gap:8px;align-items:center;margin:8px 0}.button-row input{min-width:0;padding:9px;border:1px solid #ccd3dd;border-radius:7px}.section-title{display:flex;justify-content:space-between;align-items:center}.status{font-size:13px;color:#667085}.about-row,.about-block{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 0;border-top:1px solid #edf0f4}.about-row input{flex:1;min-width:150px;padding:9px;border:1px solid #ccd3dd;border-radius:7px}.about-block>select{min-width:120px;padding:9px;border:1px solid #ccd3dd;border-radius:7px}.about-fields{display:flex;gap:8px;flex:1;flex-wrap:wrap}.about-fields input,.about-fields textarea{flex:1;min-width:150px;padding:9px;border:1px solid #ccd3dd;border-radius:7px}.about-fields [hidden]{display:none!important}.about-block button,.about-row button{padding:8px 11px}@media(max-width:650px){body{padding:12px}.card{padding:16px}.button-row{grid-template-columns:1fr 1fr}.button-row .wide{grid-column:1/-1}}
</style>
</head>
<body><main class="wrap">
<div class="top"><div><h1>寒松音乐管理后台</h1><div class="hint">寒松音乐 · 插件配置 · 关于页面 · 公告 · 设备授权 · 软件更新</div></div>
<?php if ($loggedIn): ?><form method="post"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="logout"><button class="secondary">退出登录</button></form><?php endif; ?></div>
<?php if ($message): ?><div class="notice"><?=h($message)?></div><?php endif; ?>
<?php if ($error): ?><div class="notice error"><?=h($error)?></div><?php endif; ?>
<?php if (!$loggedIn): ?>
<section class="card"><h2>管理员登录</h2><form method="post"><input type="hidden" name="action" value="login"><div class="field"><label>后台密码</label><input type="password" name="password" required autofocus></div><button>登录</button></form><p class="hint">首次安装时，初始密码是随机生成的，请在服务器文件管理器中打开 musicfree/initial-password.php 查看。</p></section>
<?php elseif (!empty($config['must_change'])): ?>
<section class="card"><h2>请先修改初始密码</h2><form method="post"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="change_password">
<div class="field"><label>初始密码</label><input type="password" name="old_password" required></div><div class="field"><label>新密码（至少 8 位）</label><input type="password" name="new_password" minlength="8" required></div><button>修改密码</button></form></section>
<?php else: ?>
<section class="card"><h2>一、音乐插件配置</h2><p class="hint">直接编辑后台配置文件（desc + plugins）。APP 启动时会自动读取并按配置加载插件。每项中的 url 是插件 JS 脚本文件地址，不是音乐 API 接口；普通用户无需填写或连接任何接口。保存时只校验 JSON 格式及插件名称、脚本地址，不限制插件数量，也不会擅自改动其他字段。</p>
<form id="pluginsForm" method="post"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="save_plugins"><div class="field"><textarea id="pluginsJson" name="plugins_json" rows="22" spellcheck="false"><?=h($pluginsRaw)?></textarea></div><button>校验并保存插件配置</button></form></section>

<section class="card"><h2>二、关于页面自定义</h2>
<p class="hint">不需要填写 JSON。按下面的表单编辑，保存后 APP“关于”页面只显示这里设置的内容。图片支持直接上传（单张最大 5 MB），链接填写公开访问的 HTTP(S) 地址。</p>
<form id="aboutForm" method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="save_about"><input type="hidden" id="aboutJson" name="about_json">
<label class="check"><input id="aboutEnabled" type="checkbox" <?=!empty($aboutData['enabled'])?'checked':''?>>启用自定义关于页面</label>
<p class="hint">未启用时，APP 关于页保留版式但内容为空（仅显示应用图标）。</p>
<div class="field"><label>头像图片地址（可留空）</label><input id="aboutAvatar" type="text" value="<?=h($aboutData['header']['avatar']??'')?>" placeholder="https://example.com/avatar.jpg"><input type="file" name="about_avatar_image" accept="image/jpeg,image/png,image/webp,image/gif"><p class="hint">可直接上传 JPG、PNG、WEBP 或 GIF，单张不超过 5 MB。</p></div>
<div class="field"><label>名称 / 简介</label><input id="aboutName" type="text" value="<?=h($aboutData['header']['name']??'')?>" placeholder="例如：寒松音乐"></div>
<div class="field"><div class="section-title"><label>联系信息</label><button type="button" class="secondary" onclick="addAboutContact()">＋ 添加联系信息</button></div><div id="aboutContacts"></div><p class="hint">例如：名称填“官方网站”，内容填“寒松音乐官网”，网址填写点击后要打开的链接。网址可以不填。</p></div>
<div class="field"><div class="section-title"><label>页面正文内容</label><button type="button" class="secondary" onclick="addAboutBlock()">＋ 添加内容</button></div><div id="aboutBlocks"></div><p class="hint">每项可选择小标题、文字、链接、图片或分隔线；可拖动排序（使用上移/下移按钮）。</p></div>
<div class="row"><button type="submit">保存关于页面</button><span class="status">保存后重新打开 APP 的“关于”页面即可读取。</span></div>
</form>
<script type="application/json" id="aboutInitial"><?=json_encode($aboutData, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT)?></script>
</section>

<section class="card"><h2>三、公告管理</h2><p class="hint">支持一张公告主图、公告标题和正文；图片可上传（最大 5 MB）或填写已有图片 URL。按钮可任意添加、单独隐藏、排序和删除。隐藏按钮仍保留在配置中。</p><form method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="save_announcement">
<label class="check"><input type="checkbox" name="announcement_enabled" value="1" <?=!empty($announcement['enabled'])?'checked':''?>> 发布公告（关闭后 APP 不弹出）</label>
<div class="field"><label>公告标题</label><input type="text" name="announcement_title" value="<?=h($announcement['title']??'')?>"></div>
<div class="field"><label>公告正文</label><textarea name="announcement_content" rows="6"><?=h($announcement['content']??'')?></textarea></div>
<div class="field"><label>公告图片（可选，单张）</label><input type="file" name="announcement_image" accept="image/jpeg,image/png,image/webp,image/gif"><div class="hint">上传新图片会自动生成公开图片地址；不上传则可使用下方图片 URL。</div></div>
<div class="field"><label>公告图片 URL（可选）</label><input type="text" name="announcement_image_url" value="<?=h($announcement['image_url']??'')?> " placeholder="https://example.com/announcement.jpg"></div>
<div class="field"><div class="section-title"><label>公告按钮</label><button type="button" class="secondary" onclick="addButton()">＋ 添加按钮</button></div><div id="buttons">
<?php foreach (($announcement['buttons']??[]) as $i=>$b): ?><div class="button-row"><input class="wide" name="button_name[<?=$i?>]" placeholder="按钮名称" value="<?=h($b['name']??'')?>"><input class="wide" name="button_url[<?=$i?>]" placeholder="https://..." value="<?=h($b['url']??'')?>"><label class="check"><input type="checkbox" name="button_show[<?=$i?>]" value="1" <?=($b['show']??true)?'checked':''?>>显示</label><input name="button_order[<?=$i?>]" type="text" value="<?=h($b['order']??$i)?>" placeholder="排序"><button type="button" class="danger" onclick="this.parentNode.remove()">删除</button></div><?php endforeach; ?>
</div></div><button>保存公告</button></form></section>

<section class="card"><h2>四、设备授权</h2>
<p class="hint">新设备首次打开 APP 后自动出现在列表中，默认开通；关闭“允许使用”即锁定。重装通常不会新增记录。坏掉或不再使用的设备可以删除；删除后它若再次打开 APP，会重新登记并开通。丢失的手机如需阻止使用，请锁定，不要删除。“关闭一键开通”会把由“一键全部开通”开通的设备恢复到原来的状态；之后单独开关过的设备不受影响。</p>
<?php if (empty($devices)): ?><p class="status">暂时没有设备记录。</p><?php else: ?>
<?php
$statusCounts = ['approved' => 0, 'disabled' => 0, 'pending' => 0];
$toRestore = 0;
foreach ($devices as $device) {
    if (isset($device['status_before_bulk'])) $toRestore++;
    $s = (string)($device['status'] ?? 'pending');
    $statusCounts[isset($statusCounts[$s]) ? $s : 'pending']++;
}
$toApprove = $statusCounts['pending'] + $statusCounts['disabled'];
$confirmText = '确定开通 ' . $toApprove . ' 台设备吗？（待审核 ' . $statusCounts['pending'] . ' 台，已锁定 ' . $statusCounts['disabled'] . ' 台）';
?>
<div class="row" style="margin-bottom:14px"><form method="post" onsubmit="return confirm(<?=h(json_encode($confirmText, JSON_UNESCAPED_UNICODE))?>)"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="approve_all_devices"><button<?=$toApprove === 0 ? ' disabled style="opacity:.5;cursor:default"' : ''?>>一键全部开通</button></form><form method="post" onsubmit="return confirm(<?=h(json_encode('确定关闭一键开通吗？' . $toRestore . ' 台设备将恢复到开通前的状态。', JSON_UNESCAPED_UNICODE))?>)"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="restore_all_devices"><button class="secondary"<?=$toRestore === 0 ? ' disabled style="opacity:.5;cursor:default"' : ''?>>关闭一键开通</button></form><span class="status">共 <?=count($devices)?> 台：已授权 <?=$statusCounts['approved']?>，待审核 <?=$statusCounts['pending']?>，已锁定 <?=$statusCounts['disabled']?></span></div>
<?php foreach ($devices as $deviceId => $device): $status = (string)($device['status'] ?? 'pending'); ?>
<div id="d-<?=h($deviceId)?>" style="display:flex;justify-content:space-between;align-items:center;gap:14px;padding:13px 0;border-top:1px solid #edf0f4;flex-wrap:wrap">
<div style="min-width:220px;flex:1"><strong><?=h($device['device_name'] ?? '未知设备')?></strong> <span class="status"><?= $status === 'approved' ? '已授权' : ($status === 'disabled' ? '已锁定' : '待审核') ?></span><div class="hint">设备编号：<?=h($deviceId)?></div><div class="hint">首次登记：<?=h($device['created_at'] ?? '未知')?> · 最后活跃：<?=h($device['last_seen'] ?? '未知')?></div>
<form method="post" action="#d-<?=h($deviceId)?>" class="row" style="margin-top:8px"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="save_device_remark"><input type="hidden" name="device_id" value="<?=h($deviceId)?>"><input type="text" name="remark" maxlength="50" value="<?=h($device['remark'] ?? '')?>" placeholder="备注，例如：使用人姓名" aria-label="设备备注" style="width:auto;flex:1;max-width:320px;padding:8px 10px"><button class="secondary">保存备注</button></form></div>
<form method="post" style="display:flex;align-items:center;gap:9px"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="set_device_status"><input type="hidden" name="device_id" value="<?=h($deviceId)?>"><label class="check"><input type="checkbox" name="device_enabled" value="1" onchange="this.form.submit()" <?=$status === 'approved' ? 'checked' : ''?>>允许使用</label></form>
<?php
$deviceLabel = (string)($device['remark'] ?? '') !== '' ? (string)$device['remark'] : (string)($device['device_name'] ?? '未知设备');
$deleteConfirm = '确定删除“' . $deviceLabel . '”吗？删除后它若再次打开 APP，会重新登记并开通' . ($status === 'disabled' ? '（锁定也随之解除）' : '') . '。要阻止它使用，请锁定而不是删除。';
?>
<form method="post" onsubmit="return confirm(<?=h(json_encode($deleteConfirm, JSON_UNESCAPED_UNICODE))?>)"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="delete_device"><input type="hidden" name="device_id" value="<?=h($deviceId)?>"><button class="danger">删除设备</button></form>
</div>
<?php endforeach; endif; ?>
</section>

<section class="card"><h2>五、软件更新</h2><p class="hint">上传 APK 并发布后，APP 的自动检查和侧边栏“检查更新”都会读取此处。撤回发布不会删除已上传的 APK。</p>
<form method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="save_update">
<div class="field"><label>版本号</label><input type="text" name="version" value="<?=h($update['version']??'0.6.2')?>" required></div>
<div class="field"><label>更新说明（每行一条）</label><textarea name="change_log" rows="4"><?=h(implode("\n",$update['changeLog']??[]))?></textarea></div>
<div class="field"><label>APK 文件</label><input type="file" name="apk" accept=".apk"><div class="hint">当前下载地址：<?=h(implode('；',$update['download']??[]))?></div></div>
<label class="check"><input type="checkbox" name="update_published" value="1" <?=!empty($update['published'])?'checked':''?>> 发布此版本更新</label>
<div class="row" style="margin-top:14px"><button>保存软件更新设置</button><span class="status">当前状态：<?=!empty($update['published'])?'已发布':'未发布 / 已撤回'?></span></div></form></section>

<section class="card"><h2>六、应用信息</h2><div class="field"><label>软件名称</label><input type="text" value="寒松音乐" readonly></div><div class="field"><label>Android 包名</label><input type="text" value="com.hansong.music" readonly></div><p class="hint">以上信息对应当前定制版 APP。修改软件名称或包名需要重新构建 APP；后台显示此信息不会自动修改已安装应用，设备授权记录由 APP 首次联网时自动登记。</p></section>

<section class="card"><h2>七、基本设置</h2><p class="hint">服务器接口运行方式：JSON 文件 + PHP 管理页面，无需数据库。PHP 版本：<?=h(PHP_VERSION)?>；插件配置文件：<?=is_writable($apiDir.'/plugins.json')?'可写':'请检查 api 目录权限'?>。</p>
<form method="post"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="action" value="change_password">
<div class="field"><label>当前密码</label><input type="password" name="old_password" required></div><div class="field"><label>新密码（至少 8 位）</label><input type="password" name="new_password" minlength="8" required></div><button>修改后台密码</button></form></section>
<?php endif; ?>
</main>
<script>
document.getElementById('pluginsForm')?.addEventListener('submit',function(event){
    const editor=document.getElementById('pluginsJson');
    try {
        const config=JSON.parse(editor.value);
        if(!config || !Array.isArray(config.plugins)) throw new Error('缺少 plugins 数组');
    } catch(error) {
        event.preventDefault();
        const message=String(error && error.message ? error.message : error);
        const match=message.match(/(?:position|at)\s+(\d+)/i);
        let detail=message;
        if(match){
            const position=Number(match[1]);
            const before=editor.value.slice(0,position);
            const line=before.split(String.fromCharCode(10)).length;
            const column=position-before.lastIndexOf(String.fromCharCode(10));
            detail='第 '+line+' 行，第 '+column+' 列';
        }
        alert('JSON 格式错误：'+detail);
    }
});
const aboutInitial=JSON.parse(document.getElementById('aboutInitial')?.textContent||'{}');
function makeAboutInput(placeholder,value=''){const input=document.createElement('input');input.type='text';input.placeholder=placeholder;input.value=value||'';return input;}
function addAboutContact(item={}) {
 const row=document.createElement('div');row.className='about-row';
 const label=makeAboutInput('名称，例如：官方网站',item.label);
 const value=makeAboutInput('显示内容，例如：寒松音乐官网',item.value);
 const url=makeAboutInput('跳转网址（可选）',item.url);
 const del=document.createElement('button');del.type='button';del.className='danger';del.textContent='删除';del.onclick=()=>row.remove();
 row.append(label,value,url,del);document.getElementById('aboutContacts').appendChild(row);
}
function addAboutBlock(item={type:'text'}) {
 const row=document.createElement('div');row.className='about-block';
 const type=document.createElement('select');
 [['heading','小标题'],['text','文字段落'],['link','超链接'],['image','图片'],['divider','分隔线']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;type.appendChild(o);});
 type.value=item.type||'text';
 const text=document.createElement('textarea');text.placeholder='填写标题或正文内容';text.value=item.text||'';text.rows=3;
 const label=makeAboutInput('链接显示名称',item.label);
 const url=makeAboutInput('图片或链接的网址',item.url);
 const caption=makeAboutInput('图片说明（可选）',item.caption);
 const imageFile=document.createElement('input');imageFile.type='file';imageFile.accept='image/jpeg,image/png,image/webp,image/gif';imageFile.title='上传图片，最大 5 MB';
 const boldWrap=document.createElement('label');boldWrap.className='check';const bold=document.createElement('input');bold.type='checkbox';bold.checked=!!item.bold;boldWrap.append(bold,document.createTextNode('加粗文字'));
 const up=document.createElement('button');up.type='button';up.className='secondary';up.textContent='上移';up.onclick=()=>{if(row.previousElementSibling)row.parentNode.insertBefore(row,row.previousElementSibling);};
 const down=document.createElement('button');down.type='button';down.className='secondary';down.textContent='下移';down.onclick=()=>{if(row.nextElementSibling)row.parentNode.insertBefore(row.nextElementSibling,row);};
 const del=document.createElement('button');del.type='button';del.className='danger';del.textContent='删除';del.onclick=()=>row.remove();
 const fields=document.createElement('div');fields.className='about-fields';fields.append(text,label,url,caption,boldWrap,imageFile);
 const refresh=()=>{const t=type.value;text.hidden=!(t==='heading'||t==='text');label.hidden=t!=='link';url.hidden=!(t==='link'||t==='image');caption.hidden=t!=='image';boldWrap.hidden=t!=='text';imageFile.hidden=t!=='image';};
 type.onchange=refresh;row.append(type,fields,up,down,del);document.getElementById('aboutBlocks').appendChild(row);refresh();
}
(aboutInitial.header?.contacts||[]).forEach(addAboutContact);
(aboutInitial.body||[]).forEach(addAboutBlock);
document.getElementById('aboutForm')?.addEventListener('submit',function(){
 const contacts=[...document.querySelectorAll('#aboutContacts .about-row')].map(r=>{const x=r.querySelectorAll('input');return {label:x[0].value.trim(),value:x[1].value.trim(),url:x[2].value.trim()};}).filter(x=>x.label||x.value||x.url);
 const rows=[...document.querySelectorAll('#aboutBlocks .about-block')].map(r=>{
  const type=r.querySelector('select').value, x=r.querySelectorAll('.about-fields input[type=text]'), area=r.querySelector('textarea'), file=r.querySelector('input[type=file]');
  if(type==='divider')return {type};
  if(type==='heading'||type==='text')return {type,text:area.value,bold:type==='text'&&r.querySelector('.about-fields input[type=checkbox]').checked};
  if(type==='link')return {type,label:x[0].value,url:x[1].value};
  return {type,url:x[1].value,caption:x[2].value,_file:file};
 });
 const body=rows.filter(x=>x.type==='divider'||(x.type==='heading'||x.type==='text'?x.text.trim():x.type==='link'?x.label.trim()&&x.url.trim():x.url.trim()||!!(x._file&&x._file.files.length)));
 body.forEach((x,index)=>{if(x._file){x._file.name='about_block_image['+index+']';delete x._file;}});
 document.getElementById('aboutJson').value=JSON.stringify({enabled:document.getElementById('aboutEnabled').checked,header:{avatar:document.getElementById('aboutAvatar').value.trim(),name:document.getElementById('aboutName').value.trim(),contacts},body},null,2);
});
function addButton(){const box=document.getElementById('buttons');const i=Date.now();const row=document.createElement('div');row.className='button-row';row.innerHTML='<input class="wide" name="button_name['+i+']" placeholder="按钮名称"><input class="wide" name="button_url['+i+']" placeholder="https://..."><label class="check"><input type="checkbox" name="button_show['+i+']" value="1" checked>显示</label><input name="button_order['+i+']" type="text" value="'+i+'" placeholder="排序"><button type="button" class="danger" onclick="this.parentNode.remove()">删除</button>';box.appendChild(row);}
</script></body></html>
