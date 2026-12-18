FROM php:8.2-apache

RUN docker-php-ext-install pdo_mysql mysqli \
    && a2enmod rewrite headers expires

# Permitir .htaccess y configurar cache para recursos estáticos
RUN sed -i 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf

WORKDIR /var/www/html
COPY . /var/www/html

# Directorios escribibles para correo simulado (.eml) y subida de fotos de miembros/productos
RUN mkdir -p /var/www/html/storage/correo \
             /var/www/html/prototipo/assets/members_info \
             /var/www/html/prototipo/assets/img \
    && chown -R www-data:www-data /var/www/html/storage \
                                  /var/www/html/prototipo/assets/members_info \
                                  /var/www/html/prototipo/assets/img

# Railway inyecta la variable PORT dinámicamente
CMD ["sh", "-c", "PORT=${PORT:-8080}; sed -i \"s/Listen 80/Listen ${PORT}/\" /etc/apache2/ports.conf && sed -i \"s/:80>/:${PORT}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
