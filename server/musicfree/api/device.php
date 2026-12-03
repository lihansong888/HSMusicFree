<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

const MAX_PENDING_DEVICES = 500;
const MAX_NEW_PER_IP_PER_HOUR = 10;

function respond(int $code, array $data): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'method_not_allowed']);
}

$input = json_decode((string)file_get_contents('php://input', false, null, 0, 4096), true);
$deviceId = is_array($input) ? (string)($input['device_id'] ?? '') : '';
if (!preg_match('/^HS-[a-f0-9]{32}$/', $deviceId)) {
    respond(400, ['error' => 'invalid_device_id']);
}

$apiDir = __DIR__;
$rawDeviceName = trim((string)($input['device_name'] ?? 'Android 手机'));
if (!preg_match('/^.{0,80}/us', $rawDeviceName, $nameMatch)) {
    $deviceName = 'Android 手机';
} else {
    $deviceName = $nameMatch[0] !== '' ? $nameMatch[0] : 'Android 手机';
}
$dataPath = $apiDir . '/.devices.json';
$lockPath = $apiDir . '/.devices.lock';
$lock = fopen($lockPath, 'c');
if ($lock === false || !flock($lock, LOCK_EX)) {
    respond(500, ['error' => 'storage_unavailable']);
}

try {
    $data = ['devices' => []];
    if (is_file($dataPath)) {
        $decoded = json_decode((string)file_get_contents($dataPath), true);
        if (!is_array($decoded) || !isset($decoded['devices']) || !is_array($decoded['devices'])) {
            // 数据损坏时不能当作空表覆盖，否则已停用的设备记录会丢失
            respond(500, ['error' => 'storage_corrupted']);
        }
        $data = $decoded;
    }

    $now = gmdate('c');
    $isNew = !isset($data['devices'][$deviceId]) || !is_array($data['devices'][$deviceId]);
    if ($isNew) {
        $ipHash = hash('sha256', (string)($_SERVER['REMOTE_ADDR'] ?? ''));
        $pending = 0;
        $recentFromIp = 0;
        foreach ($data['devices'] as $item) {
            if (($item['status'] ?? '') === 'pending') $pending++;
            if (($item['ip_hash'] ?? '') === $ipHash && strtotime((string)($item['created_at'] ?? '')) > time() - 3600) $recentFromIp++;
        }
        if ($pending >= MAX_PENDING_DEVICES || $recentFromIp >= MAX_NEW_PER_IP_PER_HOUR) {
            respond(429, ['error' => 'too_many_requests']);
        }
        $data['devices'][$deviceId] = [
            'ip_hash' => $ipHash,
            'device_id' => $deviceId,
            'status' => 'pending',
            'created_at' => $now,
            'last_seen' => $now,
            'device_name' => $deviceName,
            'app' => '寒松音乐',
        ];
    } else {
        // Keep the original authorization status; reinstall must never reset a disabled device.
        $record = $data['devices'][$deviceId];
        if (!in_array(($record['status'] ?? ''), ['pending', 'approved', 'disabled'], true)) {
            $record['status'] = 'pending';
        }
        $record['last_seen'] = $now;
        $record['device_name'] = $deviceName;
        $record['app'] = '寒松音乐';
        $data['devices'][$deviceId] = $record;
    }

    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    if ($json === false) throw new RuntimeException('json_encode_failed');
    $tmp = $dataPath . '.tmp.' . bin2hex(random_bytes(6));
    if (file_put_contents($tmp, $json . "\n", LOCK_EX) === false || !rename($tmp, $dataPath)) {
        @unlink($tmp);
        throw new RuntimeException('write_failed');
    }

    $record = $data['devices'][$deviceId];
    respond(200, [
        'device_id' => $deviceId,
        'status' => $record['status'],
        'isNew' => $isNew,
    ]);
} catch (Throwable $e) {
    respond(500, ['error' => 'storage_error']);
} finally {
    flock($lock, LOCK_UN);
    fclose($lock);
}
