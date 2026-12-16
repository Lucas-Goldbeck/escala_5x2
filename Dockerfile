FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY --chown=node:node package.json server.js auth-client.js login.html login.css login-config.js login.js index.html app.js styles.css ./
COPY --chown=node:node atual/ ./atual/
COPY --chown=node:node assets/ ./assets/

USER node
EXPOSE 8080
CMD ["node", "server.js"]
