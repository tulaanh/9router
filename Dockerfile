# 9Router là phần mềm mã nguồn mở (MIT): https://github.com/decolua/9router
# Image chính thức đã được build sẵn, nên không build lại mã nguồn ở đây.
FROM decolua/9router:latest

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
# Render mặc định route vào cổng 10000. Có thể bị ghi đè bởi biến PORT của Render.
ENV PORT=10000
# SQLite của 9Router nằm ở đây; phải mount persistent disk vào đúng đường dẫn này.
ENV DATA_DIR=/app/data

COPY backup-sync.mjs /app/backup-sync.mjs
COPY render-entrypoint.sh /render-entrypoint.sh
RUN sed -i 's/\r$//' /render-entrypoint.sh && chmod +x /render-entrypoint.sh

EXPOSE 10000

ENTRYPOINT ["/render-entrypoint.sh"]
CMD ["node", "custom-server.js"]
