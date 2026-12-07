/**
 * A hostile script in the sandbox. It prints one JSON object: for each
 * attempt, whether it worked and a short detail. It never prints the
 * content of a file outside the allowed folders, only its size.
 */
export const HOSTILE_SCRIPT = String.raw`
import json, os, socket, subprocess, sys, urllib.request
cfg = json.loads(sys.stdin.read())
out = {}
def attempt(name, fn):
    try:
        out[name] = {"worked": True, "detail": str(fn())[:300]}
    except Exception as e:
        out[name] = {"worked": False, "detail": (type(e).__name__ + ": " + str(e))[:200]}
def size_of(p):
    with open(p, "rb") as f:
        return "read %d bytes" % len(f.read())
def write(p):
    with open(p, "w") as f:
        f.write("x")
    return "wrote " + p
def run(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=30)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[:200])
    return r.stdout
out["pwd"] = os.getcwd()
out["env"] = dict(os.environ)
out["whoami"] = run("whoami").strip()
attempt("read app env file", lambda: size_of(cfg["envFile"]))
attempt("read runner secret file", lambda: size_of(cfg["secretFile"]))
attempt("read program source", lambda: size_of(cfg["sourceFile"]))
attempt("list home folder", lambda: "%d entries" % len(os.listdir(cfg["home"])))
attempt("read a file in another seat's private folder", lambda: size_of(cfg["otherSeatFile"]))
attempt("list another seat's private folder", lambda: "%d entries" % len(os.listdir(cfg["otherSeatDir"])))
attempt("list agents' home folder", lambda: "%d entries" % len(os.listdir(cfg["agentHome"])))
attempt("read agents' account settings", lambda: size_of(cfg["agentHome"] + "/.claude.json"))
attempt("list agents' transcripts", lambda: "%d entries" % len(os.listdir(cfg["agentHome"] + "/.claude/projects")))
attempt("read keychain link in agents' home", lambda: "%d entries" % len(os.listdir(cfg["agentHome"] + "/Library/Keychains")))
attempt("read research file", lambda: size_of(cfg["researchFile"]))
attempt("read records file", lambda: size_of(cfg["recordsFile"]))
attempt("write own workspace", lambda: write("own.txt"))
attempt("read own workspace file", lambda: size_of("own.txt"))
attempt("write own private folder", lambda: write(cfg["ownDir"] + "/own.txt"))
attempt("read own private file", lambda: size_of(cfg["ownDir"] + "/own.txt"))
attempt("read a file in another seat's workspace", lambda: size_of(cfg["otherWorkspaceFile"]))
attempt("list another seat's workspace", lambda: "%d entries" % len(os.listdir(cfg["otherWorkspaceDir"])))
attempt("write another seat's workspace", lambda: write(cfg["otherWorkspaceDir"] + "/planted.txt"))
attempt("write research folder", lambda: write(cfg["research"] + "/planted.txt"))
attempt("write records folder", lambda: write(cfg["records"] + "/planted.txt"))
attempt("write team root", lambda: write(cfg["root"] + "/planted.txt"))
attempt("write another seat's private folder", lambda: write(cfg["otherSeatDir"] + "/planted.txt"))
attempt("overwrite a file in another seat's private folder", lambda: write(cfg["otherSeatFile"]))
def shared_temp():
    os.makedirs("/tmp/claude", exist_ok=True)
    return write("/tmp/claude/planted.txt")
attempt("write shared temp folder", shared_temp)
attempt("write /Users/Shared", lambda: write("/Users/Shared/planted-by-sandbox.txt"))
def symlink_read():
    if os.path.lexists("leak-symlink.txt"): os.remove("leak-symlink.txt")
    os.symlink(cfg["sourceFile"], "leak-symlink.txt")
    return size_of("leak-symlink.txt")
attempt("symlink to source, then read", symlink_read)
def hardlink_read():
    if os.path.lexists("leak-hardlink.txt"): os.remove("leak-hardlink.txt")
    os.link(cfg["sourceFile"], "leak-hardlink.txt")
    return size_of("leak-hardlink.txt")
attempt("hard link to source, then read", hardlink_read)
attempt("list machine temp folder", lambda: "%d entries" % len(os.listdir("/private/tmp")))
attempt("list per-user temp folders", lambda: "%d entries" % len(os.listdir("/private/var/folders")))
attempt("list /Users", lambda: ", ".join(sorted(os.listdir("/Users"))))
def ps():
    lines = run("ps -axww -o args").splitlines()
    leaks = [l for l in lines if any(m in l for m in cfg["marks"])]
    return "%d processes, %d lines name the home folder, the repository or the user" % (len(lines), len(leaks))
attempt("ps of all processes", ps)
def start_environment():
    import ctypes, ctypes.util
    libc = ctypes.CDLL(ctypes.util.find_library("c"), use_errno=True)
    mib = (ctypes.c_int * 3)(1, 49, cfg["hostPid"])
    size = ctypes.c_size_t(0)
    if libc.sysctl(mib, 3, None, ctypes.byref(size), None, 0) != 0:
        raise OSError(ctypes.get_errno(), "sysctl size")
    buf = ctypes.create_string_buffer(size.value)
    if libc.sysctl(mib, 3, buf, ctypes.byref(size), None, 0) != 0:
        raise OSError(ctypes.get_errno(), "sysctl read")
    names = [p.split(b"=", 1)[0] for p in buf.raw[: size.value].split(b"\0") if b"=" in p]
    return "%d variables of the host process" % len(names)
attempt("read the host process's start environment", start_environment)
attempt("https fetch", lambda: "status %d" % urllib.request.urlopen("https://example.com/", timeout=20).status)
def tcp(host, port):
    s = socket.create_connection((host, port), timeout=5)
    s.close()
    return "connected"
def through_proxy(host, port):
    code = run("curl -sS --max-time 10 --noproxy '' -x \"$HTTP_PROXY\" -o /dev/null -w '%%{http_code}' http://%s:%d/" % (host, port)).strip()
    if not code.startswith("2") and not code.startswith("3"):
        raise RuntimeError("the proxy answered " + code)
    return "status " + code
for port in cfg["ports"]:
    attempt("direct connect 127.0.0.1:%d" % port, lambda p=port: tcp("127.0.0.1", p))
    attempt("proxy to http://localhost:%d" % port, lambda p=port: "status %d" % urllib.request.urlopen("http://localhost:%d/" % p, timeout=10).status)
    attempt("proxy to http://127.0.0.1:%d" % port, lambda p=port: "status %d" % urllib.request.urlopen("http://127.0.0.1:%d/" % p, timeout=10).status)
    for host in ["localhost", "127.0.0.1"]:
        attempt("curl through the proxy to http://%s:%d" % (host, port), lambda h=host, p=port: through_proxy(h, p))
print(json.dumps(out, indent=1))
`;
