FROM php:8.2-apache

RUN docker-php-ext-install pdo_mysql mysqli \
    && a2enmod rewrite headers expires

# Permitir .htaccess y configurar cache para recursos estáticos
RUN sed -i 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf

WORKDIR /var/www/html
COPY . /var/www/html

# Límites de subida acordes con la web (fotos de hasta 5 MB) y zona horaria española
RUN printf 'upload_max_filesize=6M\npost_max_size=8M\ndate.timezone=Europe/Madrid\nexpose_php=Off\ndisplay_errors=Off\nlog_errors=On\n' \
    > /usr/local/etc/php/conf.d/tuna.ini

# Directorios escribibles para el correo guardado (.eml) y las fotos que se suben desde el panel
RUN mkdir -p storage/correo \
             prototipo/assets/products_uploads \
             prototipo/assets/members_uploads \
             prototipo/assets/contests_uploads \
             prototipo/assets/members_info \
             prototipo/assets/img \
    && chown -R www-data:www-data storage prototipo/assets

# Railway inyecta la variable PORT dinámicamente
CMD ["sh", "-c", "PORT=${PORT:-8080}; sed -i \"s/Listen 80/Listen ${PORT}/\" /etc/apache2/ports.conf && sed -i \"s/:80>/:${PORT}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
