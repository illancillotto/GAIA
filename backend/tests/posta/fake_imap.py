"""A small IMAP server on a local socket: real protocol, recorded commands, no network."""

import re
import socketserver
import threading


class FakeMailServer:
    def __init__(self):
        self.password = "segreta"
        # wire name -> (flags, {uid: raw})
        self.folders = {"INBOX": ("", {}), "INBOX.Inviata": ("\\Sent", {})}
        self.uidvalidity = {}
        self.commands = []
        self.refuse = set()
        self.drop_on = None
        self.raw_list = None
        self.no_validity = False
        outer = self

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                outer.session(self.rfile, self.wfile)

        self.server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @property
    def address(self):
        return self.server.server_address

    def close(self):
        self.server.shutdown()
        self.server.server_close()

    def put(self, folder, uid, raw):
        self.folders[folder][1][uid] = raw

    def session(self, rfile, wfile):
        current = {}
        wfile.write(b"* OK pronto\r\n")
        for line in rfile:
            text = line.decode("utf-8", "replace").rstrip("\r\n")
            tag, _, command = text.partition(" ")
            self.commands.append(command)
            if self.drop_on and self.drop_on in command:
                return
            name = command.split(" ")[0]
            if name == "EXAMINE":
                folder = command.split(" ", 1)[1]
                current = self.folders[folder][1]
            done = self.answer(wfile, command, current)
            wfile.write(f"{tag} {done}\r\n".encode())
            if name == "LOGOUT":
                return

    def answer(self, wfile, command, current):
        if any(word in command for word in self.refuse):
            return "NO rifiutato"
        name = command.split(" ")[0]
        if name == "CAPABILITY":
            wfile.write(b"* CAPABILITY IMAP4rev1\r\n")
        elif name == "LOGIN" and f'"{self.password}"' not in command:
            return "NO credenziali errate"
        elif name == "LIST":
            self.list(wfile)
        elif name == "EXAMINE":
            folder = command.split(" ", 1)[1]
            wfile.write(f"* {len(current)} EXISTS\r\n".encode())
            if not self.no_validity:
                value = self.uidvalidity.get(folder, 7)
                wfile.write(f"* OK [UIDVALIDITY {value}] ok\r\n".encode())
            return "OK [READ-ONLY] aperta"
        elif command.startswith("UID SEARCH"):
            found = " ".join(map(str, self.select(command.rsplit(" ", 1)[1], current)))
            wfile.write(f"* SEARCH {found}\r\n".encode())
        elif command.startswith("UID FETCH"):
            self.fetch(wfile, command, current)
        return "OK fatto"

    def list(self, wfile):
        if self.raw_list is not None:
            wfile.write(self.raw_list)
            return
        for wire, (flags, _) in self.folders.items():
            wfile.write(f'* LIST ({flags}) "." {wire}\r\n'.encode())

    @staticmethod
    def select(spec, current):
        uids = sorted(current)
        if not uids:
            return []
        start, colon, end = spec.partition(":")
        low = uids[-1] if start == "*" else int(start)
        high = uids[-1] if not colon or end == "*" else int(end)
        if not colon and start != "*":
            high = low
        low, high = min(low, high), max(low, high)
        return [uid for uid in uids if low <= uid <= high]

    def fetch(self, wfile, command, current):
        spec, what = re.fullmatch(r"UID FETCH (\S+) (.+)", command).groups()
        for uid in self.select(spec, current):
            raw = current[uid]
            if what == "(RFC822.SIZE)":
                wfile.write(f"* {uid} FETCH (UID {uid} RFC822.SIZE {len(raw)})\r\n".encode())
            else:
                wfile.write(f"* {uid} FETCH (UID {uid} BODY[] {{{len(raw)}}}\r\n".encode())
                wfile.write(raw + b")\r\n")
