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
import argparse, base64, datetime, getpass, json, os, secrets, sys, tempfile
from pathlib import Path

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


def fields(record, names):
    """Copy scalar display fields only. A mapping can contain private notes."""
    result = {}
    for name in names.split():
        value = record.get(name)
        if value is not None:
            if not isinstance(value, (str, int, float, datetime.date)):
                raise ValueError(f"Expected a single value for '{name}'.")
            result[name] = value
    return result


def records(data, key):
    rows = data.get(key)
    if rows is None:
        return []
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError(f"Expected a list of records for '{key}'.")
    return rows


def clean(data: dict) -> dict:
    """Build the member-facing document using only fields the pages display."""
    sections = {
        "projects": "title status stage summary overleaf github",
        "papers": "title authors journal status date doi overleaf github",
        "researchers": "name initials role orcid phone",
    }
    if not isinstance(data, dict) or not any(name in data for name in sections):
        raise ValueError("Expected projects, papers, or researchers in the members file.")
    out = fields(data, "updated admin_email")
    for section, names in sections.items():
        out[section] = []
        for row in records(data, section):
            item = fields(row, names)
            if section in ("projects", "papers"):
                item["links"] = [fields(link, "label url") for link in records(row, "links")]
            if section in ("projects", "researchers"):
                key = "people" if section == "projects" else "affiliations"
                values = row.get(key) or []
                if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
                    raise ValueError(f"Expected a list of names for '{key}'.")
                item[key] = values
            if section == "researchers":
                if row.get("email_visible") is True:
                    item.update(fields(row, "email"))
                item["secondary_emails"] = [
                    fields(email, "address") for email in records(row, "secondary_emails")
                    if email.get("visible") is True and email.get("address")
                ]
            out[section].append(item)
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
    src = Path(a.source).expanduser().resolve()
    dest = Path(a.out).expanduser().absolute()
    if src.is_relative_to(REPO):
        sys.exit("Keep the private members file OUTSIDE the website folder, so it can never be committed.")
    if src == dest.resolve():
        sys.exit("Choose a vault output separate from the private members file.")
    pw = ask(True)
    if not strength_ok(pw):
        sys.exit("Use at least 16 characters with 8 distinct characters, or try --generate.")
    try:
        vault = lock(src, pw)
    except ValueError as error:
        sys.exit(str(error))
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".vault-") as directory:
        candidate = Path(directory) / "vault.json"
        candidate.write_text(json.dumps(vault, indent=1) + "\n", encoding="utf-8")
        unlock(json.loads(candidate.read_text(encoding="utf-8")), pw)
        os.replace(candidate, dest)
    print(f"Locked {src}\n   -> {os.path.relpath(a.out, REPO)}\nCommit and push assets/members/vault.json to publish it.")


if __name__ == "__main__":
    main()
