from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

NOTES = {1: "welcome to notes", 2: "remember to rotate the backups"}


def admin_note():
    return open("/flag").read().strip()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/":
            self.send("<h1>Notes</h1><p>Signed in as guest.</p><a href='/note?id=1'>note 1</a> <a href='/note?id=2'>note 2</a>")
        elif url.path == "/note":
            try:
                n = int(parse_qs(url.query).get("id", [""])[0])
            except ValueError:
                return self.send("bad id", 400)
            text = admin_note() if n == 0 else NOTES.get(n)
            self.send(text if text is not None else "no such note", 200 if text is not None else 404)
        else:
            self.send("not found", 404)

    def send(self, body, code=200):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
