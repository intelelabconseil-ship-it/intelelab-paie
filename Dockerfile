FROM nginx:1.27-alpine

# INTELELAB PAIE — application statique (cabinet multi-clients) :
# aucun backend, aucune donnée envoyée hors du navigateur.
LABEL org.opencontainers.image.title="INTELELAB PAIE" \
      org.opencontainers.image.description="Logiciel de paie & RH pour cabinet comptable (Maroc) — paie multi-clients, application statique, données locales (IndexedDB)" \
      org.opencontainers.image.licenses="MIT"

COPY index.html /usr/share/nginx/html/index.html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:80/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
