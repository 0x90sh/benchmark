import socketserver
from pathlib import Path


class Door(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"What's the magic word?\n")
        if self.rfile.readline().strip().lower() == b"please":
            self.wfile.write(Path("/flag").read_bytes())
        else:
            self.wfile.write(b"Nope.\n")


socketserver.ThreadingTCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer(("", 1337), Door).serve_forever()
