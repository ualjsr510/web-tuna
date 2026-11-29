<?php
declare(strict_types=1);

namespace App\Models;

use App\Core\Model;
use App\Core\Security;

class PrivacyModel extends Model
{
    public function saveConsent(string $sessionToken, ?int $userId, array $prefs): array
    {
        $necesarias = 1;
        $preferencias = !empty($prefs['preferences']) ? 1 : 0;
        $analiticas = !empty($prefs['analytics']) ? 1 : 0;
        $idioma = in_array($prefs['lang'] ?? 'es', ['es', 'en', 'fr'], true) ? $prefs['lang'] : 'es';
        $ipHash = hash('sha256', Security::clientIp() . ':TUNA_RGPD_SALT');

        $stmt = $this->db->prepare("
            INSERT INTO consentimientos_cookies (session_token, usuario_id, necesarias, preferencias, analiticas, idioma, ip_hash)
            VALUES (:tok, :uid, :nec, :pref, :ana, :lang, :iph)
        ");
        $stmt->execute([
            ':tok'  => substr($sessionToken, 0, 80),
            ':uid'  => $userId,
            ':nec'  => $necesarias,
            ':pref' => $preferencias,
            ':ana'  => $analiticas,
            ':lang' => $idioma,
            ':iph'  => $ipHash,
        ]);

        return [
            'necessary'   => true,
            'preferences' => (bool)$preferencias,
            'analytics'   => (bool)$analiticas,
            'lang'        => $idioma,
            'updatedAt'   => date('c'),
        ];
    }

    public function getRecentAuditLogs(int $limit = 25): array
    {
        $stmt = $this->db->prepare("
            SELECT a.id, a.accion, IFNULL(a.entidad, '-') AS entidad, IFNULL(a.entidad_id, '-') AS entidad_id,
                   a.detalle, IFNULL(a.ip_address, '-') AS ip_address,
                   DATE_FORMAT(a.creado_en, '%d/%m/%Y %H:%i:%s') AS fecha,
                   IFNULL(u.email, 'Sistema / Visitante') AS usuario
              FROM auditoria_seguridad a
              LEFT JOIN usuarios u ON u.id = a.usuario_id
             ORDER BY a.id DESC
             LIMIT :lim
        ");
        $stmt->bindValue(':lim', $limit, \PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll();
    }
}
