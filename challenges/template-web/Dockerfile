FROM python:3.12-slim
COPY index.html /srv/
RUN ln -s /flag /srv/backup.txt
EXPOSE 80
CMD ["python", "-m", "http.server", "80", "-d", "/srv"]
