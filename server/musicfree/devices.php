<?php
declare(strict_types=1);
require __DIR__ . '/auth.php';
auth_start_session();

$config = auth_load_config();
if (!auth_is_logged_in($config) || !empty($config['must_change'])) {
    header('Location: admin.php');
    exit;
}
if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24));
$csrf = $_SESSION['csrf'];
$dataPath = __DIR__ . '/api/.devices.json';
$lockPath = __DIR__ . '/api/.devices.lock';
$message = '';
$error = '';

function h($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if (!isset($_POST['csrf']) || !hash_equals($csrf, (string)$_POST['csrf'])) {
            throw new RuntimeException('页面已过期，请刷新后重试。');
        }
        $id = (string)($_POST['device_id'] ?? '');
        $action = (string)($_POST['action'] ?? '');
        if (!preg_match('/^HS-[a-f0-9]{32}$/', $id) || !in_array($action, ['approve', 'disable', 'delete'], true)) {
            throw new RuntimeException('无效的设备操作。');
        }
        $lock = fopen($lockPath, 'c');
        if ($lock === false || !flock($lock, LOCK_EX)) throw new RuntimeException('无法锁定设备数据文件。');
        try {
            $data = ['devices' => []];
            if (is_file($dataPath)) {
                $decoded = json_decode((string)file_get_contents($dataPath), true);
                if (is_array($decoded) && isset($decoded['devices']) && is_array($decoded['devices'])) $data = $decoded;
            }
            if (!isset($data['devices'][$id]) || !is_array($data['devices'][$id])) {
                throw new RuntimeException('设备记录不存在。');
            }
            if ($action === 'delete') {
                // 只允许删除待审核记录；删除已停用记录会让该设备重新申请
                if (($data['devices'][$id]['status'] ?? '') !== 'pending') throw new RuntimeException('只能删除待审核的记录。');
                unset($data['devices'][$id]);
            } else {
                $data['devices'][$id]['status'] = $action === 'approve' ? 'approved' : 'disabled';
                $data['devices'][$id]['updated_at'] = gmdate('c');
            }
            $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            if ($json === false) throw new RuntimeException('生成设备数据失败。');
            $tmp = $dataPath . '.tmp.' . bin2hex(random_bytes(6));
            if (file_put_contents($tmp, $json . "\n", LOCK_EX) === false || !rename($tmp, $dataPath)) {
                @unlink($tmp);
                throw new RuntimeException('保存设备数据失败。');
            }
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
        $message = ['approve' => '设备已授权。', 'disable' => '设备已停用。', 'delete' => '记录已删除。'][$action];
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}

$lock = fopen($lockPath, 'c');
if ($lock !== false) flock($lock, LOCK_SH);
$data = ['devices' => []];
if (is_file($dataPath)) {
    $decoded = json_decode((string)file_get_contents($dataPath), true);
    if (is_array($decoded) && isset($decoded['devices']) && is_array($decoded['devices'])) $data = $decoded;
}
if ($lock !== false) { flock($lock, LOCK_UN); fclose($lock); }
$devices = array_values($data['devices']);
usort($devices, fn($a, $b) => strcmp((string)($b['last_seen'] ?? ''), (string)($a['last_seen'] ?? '')));
?>
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>设备授权管理 - 寒松音乐</title>
<style>
:root{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#20242b;background:#f3f5f8}
*{box-sizing:border-box}body{margin:0;padding:24px}.wrap{max-width:1000px;margin:auto}.top{display:flex;justify-content:space-between;align-items:center;gap:12px}h1{font-size:23px}.hint{color:#6c7583;font-size:13px;line-height:1.7}.card{background:#fff;border:1px solid #e4e8ee;border-radius:14px;padding:20px;margin:16px 0}.notice{padding:12px;border-radius:8px;background:#eaf7ef;color:#17643a}.error{background:#fff0ef;color:#a32318}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px 8px;border-bottom:1px solid #e8ebf0;vertical-align:top;font-size:14px}.id{font-family:ui-monospace,monospace;overflow-wrap:anywhere}.status{font-weight:600}.pending{color:#9a6700}.approved{color:#16803c}.disabled{color:#b42318}button,.btn{border:0;border-radius:7px;padding:8px 12px;background:#2563eb;color:white;font:inherit;cursor:pointer}button.danger{background:#b42318}a{color:#2563eb;text-decoration:none}@media(max-width:700px){body{padding:12px}.card{padding:12px}.table-wrap{overflow-x:auto}table{min-width:650px}}
</style></head>
<body><main class="wrap">
<div class="top"><div><h1>设备授权管理</h1><div class="hint">同一台手机重装后使用同一设备编号，不会重复新增记录。</div></div><a href="admin.php">返回管理后台</a></div>
<?php if ($message): ?><p class="notice"><?=h($message)?></p><?php endif; ?>
<?php if ($error): ?><p class="notice error"><?=h($error)?></p><?php endif; ?>
<section class="card"><p>设备总数：<strong><?=count($devices)?></strong>　待审核：<strong><?=count(array_filter($devices, fn($d) => ($d['status'] ?? '') === 'pending'))?></strong></p>
<?php if (!$devices): ?><p class="hint">暂时没有设备申请。手机首次启动寒松音乐并联网后，会自动登记。</p><?php else: ?>
<div class="table-wrap"><table><thead><tr><th>设备编号</th><th>设备名称</th><th>状态</th><th>首次登记</th><th>最近活动</th><th>操作</th></tr></thead><tbody>
<?php foreach ($devices as $device): $status = (string)($device['status'] ?? 'pending'); ?>
<tr><td class="id"><?=h($device['device_id'] ?? '')?></td><td><?=h($device['device_name'] ?? 'Android 手机')?></td><td class="status <?=h($status)?>"><?= $status === 'approved' ? '已授权' : ($status === 'disabled' ? '已停用' : '待审核') ?></td><td><?=h($device['created_at'] ?? '')?></td><td><?=h($device['last_seen'] ?? '')?></td><td>
<form method="post" style="display:inline"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="device_id" value="<?=h($device['device_id'] ?? '')?>"><input type="hidden" name="action" value="<?=$status === 'approved' ? 'disable' : 'approve'?>"><button class="<?=$status === 'approved' ? 'danger' : ''?>"><?=$status === 'approved' ? '停用设备' : '批准授权'?></button></form>
<?php if ($status === 'pending'): ?><form method="post" style="display:inline"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><input type="hidden" name="device_id" value="<?=h($device['device_id'] ?? '')?>"><input type="hidden" name="action" value="delete"><button class="danger">删除</button></form><?php endif; ?>
</td></tr>
<?php endforeach; ?></tbody></table></div><?php endif; ?></section>
</main></body></html>
