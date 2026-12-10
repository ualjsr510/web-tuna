<?php
declare(strict_types=1);

/**
 * Endpoint sencillo que lista las imágenes de assets/gallery_photos/
 * y las devuelve como JSON para que la galería de Fotos.html se rellene sola.
 */
header('Content-Type: application/json; charset=utf-8');

$dir = __DIR__ . '/assets/gallery_photos/';
$extensiones = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
$fotos = [];

if (is_dir($dir)) {
    $archivos = scandir($dir);
    foreach ($archivos as $archivo) {
        $ruta = $dir . $archivo;
        if (!is_file($ruta)) {
            continue;
        }
        $ext = strtolower(pathinfo($archivo, PATHINFO_EXTENSION));
        if (in_array($ext, $extensiones, true)) {
            $fotos[] = $archivo;
        }
    }
    sort($fotos);
}

echo json_encode($fotos, JSON_UNESCAPED_UNICODE);
