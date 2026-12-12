<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Security;
use App\Core\Validator;
use App\Models\ProductModel;

class ProductController extends Controller
{
    public function list(): never
    {
        $filters = $this->getInput();
        $model = new ProductModel();
        $this->json([
            'success'    => true,
            'products'   => $model->getAll($filters),
            'categories' => $model->getCategories(),
        ]);
    }

    public function create(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $nombre = $v->requiredText('nombre', $input['nombre'] ?? '', 'El nombre del producto', 3, 150);
        $precio = $v->positiveFloat('precio', $input['precio'] ?? '', 'El precio del producto', 0.50, 5000.00);
        $stock  = $v->intRange('stock', $input['stock'] ?? 10, 'El stock disponible', 0, 10000);
        $desc   = $v->requiredText('descripcion', $input['descripcion'] ?? '', 'La descripción del producto', 10, 600);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ProductModel();
        $created = $model->create([
            'nombre'      => $nombre,
            'precio'      => $precio,
            'stock'       => $stock,
            'descripcion' => $desc,
            'categoria'   => Security::clean($input['categoria'] ?? 'indumentaria'),
            'opciones'    => Security::clean($input['opciones'] ?? 'Estándar'),
            'imagen_url'  => $this->storeUploadedImage('imagen', 'products_uploads', 'producto') ?: Security::clean($input['imagen_url'] ?? '../assets/img/prod_capa.jpg'),
        ]);

        Security::audit((int)$admin['id'], 'PRODUCT_CREATED', 'productos', (string)($created['id'] ?? ''), "Alta producto: {$nombre}");

        $this->json(['success' => true, 'product' => $created, 'products' => $model->getAll()]);
    }

    public function update(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $v = new Validator();
        $id     = $v->intRange('id', $input['id'] ?? 0, 'El identificador del producto', 1, 999999);
        $nombre = $v->requiredText('nombre', $input['nombre'] ?? '', 'El nombre del producto', 3, 150);
        $precio = $v->positiveFloat('precio', $input['precio'] ?? '', 'El precio del producto', 0.50, 5000.00);
        $stock  = $v->intRange('stock', $input['stock'] ?? 0, 'El stock disponible', 0, 10000);
        $desc   = $v->requiredText('descripcion', $input['descripcion'] ?? '', 'La descripción del producto', 10, 600);

        if ($v->hasErrors()) {
            $this->json(['success' => false, 'error' => $v->firstError(), 'errors' => $v->getErrors()], 422);
        }

        $model = new ProductModel();
        $updated = $model->update($id, [
            'nombre'      => $nombre,
            'precio'      => $precio,
            'stock'       => $stock,
            'descripcion' => $desc,
            'categoria'   => Security::clean($input['categoria'] ?? ''),
            'imagen_url'  => $this->storeUploadedImage('imagen', 'products_uploads', 'producto') ?: Security::clean($input['imagen_url'] ?? ''),
        ]);

        Security::audit((int)$admin['id'], 'PRODUCT_UPDATED', 'productos', (string)$id, "Modificación producto: {$nombre}");

        $this->json(['success' => true, 'product' => $updated, 'products' => $model->getAll()]);
    }

    public function delete(): never
    {
        $input = $this->getInput();
        $this->requirePostAndCsrf($input);
        $admin = $this->requireAdmin();

        $id = (int)($input['id'] ?? 0);
        if ($id <= 0) {
            $this->json(['success' => false, 'error' => 'Selecciona un producto válido para eliminar.'], 422);
        }

        $model = new ProductModel();
        $model->delete($id);
        Security::audit((int)$admin['id'], 'PRODUCT_DELETED', 'productos', (string)$id, "Baja lógica de producto #{$id}");

        $this->json(['success' => true, 'products' => $model->getAll()]);
    }

    public function exportXml(): never
    {
        $this->requireAdmin();
        $items = (new ProductModel())->getAll($this->getInput());
        $dom = new \DOMDocument('1.0', 'UTF-8');
        $dom->formatOutput = true;
        $root = $dom->createElement('catalogoProductos');
        $root->setAttribute('generadoEn', date('c'));
        $dom->appendChild($root);

        foreach ($items as $p) {
            $el = $dom->createElement('producto');
            $el->setAttribute('id', (string)$p['id']);
            $el->setAttribute('codigo', (string)$p['codigo']);
            $el->setAttribute('categoria', (string)$p['categoria']);
            foreach (['nombre' => $p['nombre'], 'precio' => number_format($p['precio'], 2, '.', ''), 'stock' => (string)$p['stock'], 'opciones' => $p['opciones'], 'descripcion' => $p['descripcion']] as $k => $val) {
                $child = $dom->createElement($k);
                $child->appendChild($dom->createTextNode((string)$val));
                $el->appendChild($child);
            }
            $root->appendChild($el);
        }

        $this->xmlResponse((string)$dom->saveXML(), 'productos_tuna.xml');
    }
}
