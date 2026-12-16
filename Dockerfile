FROM nginx:alpine

COPY index.html app.js styles.css /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
COPY atual/ /usr/share/nginx/html/atual/

EXPOSE 80
