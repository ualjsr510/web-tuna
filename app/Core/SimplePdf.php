<?php
declare(strict_types=1);

namespace App\Core;

/** Generador mínimo de PDF de texto (A4, Helvetica) sin librerías externas. */
class SimplePdf
{
    private const PAGE_HEIGHT = 842;
    private const MARGIN = 56;

    /** @var string[] */
    private array $pages = [];
    private string $current = '';
    private float $y = self::PAGE_HEIGHT - self::MARGIN;

    public function text(string $text, int $size = 11, bool $bold = false): void
    {
        $maxChars = (int)floor((595 - 2 * self::MARGIN) / ($size * ($bold ? 0.56 : 0.5)));
        foreach (preg_split('/\R/u', $text) ?: [] as $paragraph) {
            $latin = iconv('UTF-8', 'Windows-1252//TRANSLIT//IGNORE', $paragraph);
            foreach (explode("\n", wordwrap($latin === false ? '' : $latin, $maxChars, "\n", true)) as $line) {
                $this->line($line, $size, $bold);
            }
        }
    }

    public function space(int $points = 10): void
    {
        $this->y -= $points;
    }

    private function line(string $latin, int $size, bool $bold): void
    {
        $leading = $size * 1.45;
        if ($this->y - $leading < self::MARGIN) {
            $this->pages[] = $this->current;
            $this->current = '';
            $this->y = self::PAGE_HEIGHT - self::MARGIN;
        }
        $this->y -= $leading;
        $escaped = strtr($latin, ['\\' => '\\\\', '(' => '\\(', ')' => '\\)', "\r" => '']);
        $this->current .= sprintf("BT /%s %d Tf %d %s Td (%s) Tj ET\n", $bold ? 'F2' : 'F1', $size, self::MARGIN, number_format($this->y, 1, '.', ''), $escaped);
    }

    public function output(): string
    {
        $pages = [...$this->pages, $this->current];
        $objects = [
            1 => '<< /Type /Catalog /Pages 2 0 R >>',
            3 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
            4 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        ];
        $kids = [];
        foreach ($pages as $i => $content) {
            $pageId = 5 + $i * 2;
            $kids[] = "{$pageId} 0 R";
            $objects[$pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' . ($pageId + 1) . ' 0 R >>';
            $objects[$pageId + 1] = '<< /Length ' . strlen($content) . " >>\nstream\n{$content}endstream";
        }
        $objects[2] = '<< /Type /Pages /Kids [' . implode(' ', $kids) . '] /Count ' . count($kids) . ' >>';
        ksort($objects);

        $pdf = "%PDF-1.4\n";
        $xref = '';
        foreach ($objects as $id => $object) {
            $xref .= sprintf("%010d 00000 n \n", strlen($pdf));
            $pdf .= "{$id} 0 obj\n{$object}\nendobj\n";
        }
        $size = count($objects) + 1;
        return $pdf . "xref\n0 {$size}\n0000000000 65535 f \n{$xref}trailer\n<< /Size {$size} /Root 1 0 R >>\nstartxref\n" . strlen($pdf) . "\n%%EOF\n";
    }
}
