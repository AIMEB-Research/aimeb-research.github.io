#!/usr/bin/env python3
"""Lock (encrypt) the AIMEB members data for the website.

The private members file (YAML) never goes into the repository. This script
reads it, drops any email address a member has chosen to hide, and writes
assets/members/vault.json, encrypted with AES-256-GCM using a key derived
from the lab password (PBKDF2-SHA-256, 600,000 rounds, random salt). The
members pages decrypt it in the browser with the built-in Web Crypto API.

Usage (from the repository folder):
  python3 scripts/members/lock.py PATH/TO/members.yml          # asks for the password twice
  python3 scripts/members/lock.py --generate                    # suggests a strong password
  python3 scripts/members/lock.py --check                       # tests a password against the live vault
Needs:  pip install cryptography pyyaml   (both come with Anaconda)
"""
import argparse, base64, datetime, getpass, json, os, secrets, sys

ITERATIONS = 600_000
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
VAULT = os.path.join(REPO, "assets", "members", "vault.json")
WORDS_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"  # no l, o, 0, 1


def need(mod):
    try:
        return __import__(mod)
    except ImportError:
        sys.exit(f"Missing Python package '{mod}'. Install it with:  pip install cryptography pyyaml")


def derive(password: str, salt: bytes) -> bytes:
    need("cryptography")
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    from cryptography.hazmat.primitives import hashes
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ITERATIONS).derive(password.encode("utf-8"))


def clean(data: dict) -> dict:
    """Remove anything that must not reach lab members: hidden emails, private notes."""
    out = dict(data)
    out.pop("private_notes", None)
    people = []
    for r in data.get("researchers", []) or []:
        r = dict(r)
        if not r.pop("email_visible", False):
            r.pop("email", None)
        sec = []
        for s in r.pop("secondary_emails", []) or []:
            if isinstance(s, dict) and s.get("visible") and s.get("address"):
                sec.append({"address": s["address"]})
        r["secondary_emails"] = sec
        r.pop("notes", None)
        people.append(r)
    out["researchers"] = people
    if not out.get("updated"):
        out["updated"] = datetime.date.today().isoformat()
    return out


def jsonable(o):
    if isinstance(o, (datetime.date, datetime.datetime)):
        return o.isoformat()
    raise TypeError(str(type(o)))


def lock(src: str, password: str) -> dict:
    yaml = need("yaml")
    need("cryptography")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    with open(src, encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    for key in ("projects", "papers", "researchers"):
        if not isinstance(data.get(key, []), list):
            sys.exit(f"'{key}' in {src} must be a list.")
    data = clean(data)
    plain = json.dumps(data, ensure_ascii=False, default=jsonable).encode("utf-8")
    salt, iv = secrets.token_bytes(16), secrets.token_bytes(12)
    ct = AESGCM(derive(password, salt)).encrypt(iv, plain, None)
    b = lambda x: base64.b64encode(x).decode("ascii")
    return {"v": 1, "cipher": "AES-256-GCM", "kdf": "PBKDF2-SHA-256",
            "iterations": ITERATIONS, "salt": b(salt), "iv": b(iv), "data": b(ct)}


def unlock(vault: dict, password: str) -> dict:
    need("cryptography")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    d = lambda x: base64.b64decode(x)
    key = derive(password, d(vault["salt"]))
    return json.loads(AESGCM(key).decrypt(d(vault["iv"]), d(vault["data"]), None))


def strength_ok(pw: str) -> bool:
    return len(pw) >= 16 and len(set(pw)) >= 8


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", nargs="?", help="private members YAML file")
    ap.add_argument("--generate", action="store_true", help="print a strong random lab password and exit")
    ap.add_argument("--check", action="store_true", help="check a password against the current vault")
    ap.add_argument("--password-env", metavar="VAR", help="read the password from this environment variable")
    ap.add_argument("--out", default=VAULT, help="where to write the vault (default: assets/members/vault.json)")
    a = ap.parse_args()

    if a.generate:
        groups = ["".join(secrets.choice(WORDS_ALPHABET) for _ in range(5)) for _ in range(5)]
        print("-".join(groups))
        print("\nAbout 125 bits of randomness. Store it in Apple Passwords or another password manager.", file=sys.stderr)
        return

    def ask(confirm: bool) -> str:
        if a.password_env:
            pw = os.environ.get(a.password_env, "")
            if not pw:
                sys.exit(f"Environment variable {a.password_env} is empty.")
            return pw
        pw = getpass.getpass("Lab password: ")
        if confirm and getpass.getpass("Repeat the password: ") != pw:
            sys.exit("The two passwords don't match. Nothing was changed.")
        return pw

    if a.check:
        with open(a.out, encoding="utf-8") as f:
            vault = json.load(f)
        try:
            data = unlock(vault, ask(False))
        except Exception:
            sys.exit("That password does NOT open the current vault.")
        print(f"Password OK. The vault holds {len(data.get('projects', []))} projects, "
              f"{len(data.get('papers', []))} papers, and {len(data.get('researchers', []))} researchers "
              f"(updated {data.get('updated', '?')}).")
        return

    if not a.source:
        ap.error("give the path to your private members file, or use --generate / --check")
    src = os.path.abspath(os.path.expanduser(a.source))
    if src.startswith(REPO + os.sep):
        sys.exit("Keep the private members file OUTSIDE the website folder, so it can never be committed.")
    pw = ask(True)
    if not strength_ok(pw):
        print("Warning: use at least 16 characters (try --generate). The locked file is public, so a weak\n"
              "password can be guessed offline.", file=sys.stderr)
        if not a.password_env and input("Use it anyway? [y/N] ").strip().lower() != "y":
            sys.exit("Nothing was changed.")
    vault = lock(src, pw)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(vault, f, indent=1)
        f.write("\n")
    assert unlock(vault, pw)  # round-trip check
    print(f"Locked {src}\n   -> {os.path.relpath(a.out, REPO)}\nCommit and push assets/members/vault.json to publish it.")


if __name__ == "__main__":
    main()
