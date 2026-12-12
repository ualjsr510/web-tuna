<?php
declare(strict_types=1);

/**
 * Endpoint sencillo que lee la información de los miembros desde assets/members_info/
 * (members.json y cualquier fichero *.json individual adicional) y la devuelve como JSON.
 */
header('Content-Type: application/json; charset=utf-8');

$dir = __DIR__ . '/assets/members_info/';
$miembros = [];

if (is_dir($dir)) {
    $mainJson = $dir . 'members.json';
    if (is_file($mainJson)) {
        $decoded = json_decode((string)file_get_contents($mainJson), true);
        if (is_array($decoded)) {
            foreach ($decoded as $item) {
                if (is_array($item) && !empty($item['nombre'])) {
                    $miembros[] = $item;
                }
            }
        }
    }

    $archivos = scandir($dir);
    if (is_array($archivos)) {
        sort($archivos);
        foreach ($archivos as $archivo) {
            if ($archivo === 'members.json') {
                continue;
            }
            $ruta = $dir . $archivo;
            if (!is_file($ruta)) {
                continue;
            }
            if (strtolower(pathinfo($archivo, PATHINFO_EXTENSION)) !== 'json') {
                continue;
            }
            $decoded = json_decode((string)file_get_contents($ruta), true);
            if (!is_array($decoded)) {
                continue;
            }
            if (isset($decoded['nombre'])) {
                $miembros[] = $decoded;
            } else {
                foreach ($decoded as $item) {
                    if (is_array($item) && !empty($item['nombre'])) {
                        $miembros[] = $item;
                    }
                }
            }
        }
    }
}

echo json_encode($miembros, JSON_UNESCAPED_UNICODE);
