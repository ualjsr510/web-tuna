<?php
declare(strict_types=1);

/**
 * Script ejecutable por CLI / Tarea programada (Windows Task Scheduler o cron)
 * para enviar felicitaciones de cumpleaños a los clientes que cumplen años hoy.
 * Uso: C:\xampp\php\php.exe C:\xampp\htdocs\tuna\app\Scripts\send_birthdays.php
 */
require_once dirname(__DIR__) . '/Core/Autoloader.php';

$sent = (new \App\Models\UserModel())->sendTodayBirthdayGreetings();
echo "Felicitaciones de cumpleaños enviadas hoy: {$sent}\n";
