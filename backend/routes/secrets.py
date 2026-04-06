from fastapi import APIRouter, HTTPException
from config import get_env_path
from models import SecretUpdate, SecretCreate
from pathlib import Path

router = APIRouter()

SENSITIVE_PREFIXES = ["KEY", "TOKEN", "SECRET", "PASSWORD", "PASS", "API", "AUTH"]

def is_sensitive(key: str) -> bool:
    k = key.upper()
    return any(p in k for p in SENSITIVE_PREFIXES)

def parse_env(path: Path) -> list[dict]:
    secrets = []
    if not path.exists():
        return secrets
    for line in path.read_text().splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "=" in stripped:
            key, _, value = stripped.partition("=")
            key = key.strip()
            value = value.strip()
            # Strip surrounding quotes if present
            if value.startswith('"') and value.endswith('"'):
                value = value[1:-1]
            elif value.startswith("'") and value.endswith("'"):
                value = value[1:-1]
            secrets.append({
                "key": key,
                "value": value,
                "sensitive": is_sensitive(key),
            })
    return secrets

def write_env(path: Path, secrets: list[dict]):
    lines = []
    for s in secrets:
        lines.append(f"{s['key']}={s['value']}")
    path.write_text("\n".join(lines) + "\n")

@router.get("/{profile}")
def list_secrets(profile: str):
    path = get_env_path(profile)
    return parse_env(path)

@router.put("/{profile}/{key}")
def update_secret(profile: str, key: str, data: SecretUpdate):
    path = get_env_path(profile)
    secrets = parse_env(path)
    found = False
    for s in secrets:
        if s["key"] == key:
            s["value"] = data.value
            found = True
    if not found:
        secrets.append({"key": key, "value": data.value, "sensitive": is_sensitive(key)})
    write_env(path, secrets)
    return {"updated": key}

@router.post("/{profile}")
def create_secret(profile: str, data: SecretCreate):
    path = get_env_path(profile)
    secrets = parse_env(path)
    if any(s["key"] == data.key for s in secrets):
        raise HTTPException(409, detail=f"Key {data.key} already exists. Use PUT to update.")
    secrets.append({"key": data.key, "value": data.value, "sensitive": is_sensitive(data.key)})
    write_env(path, secrets)
    return {"created": data.key}

@router.delete("/{profile}/{key}")
def delete_secret(profile: str, key: str):
    path = get_env_path(profile)
    before = parse_env(path)
    after = [s for s in before if s["key"] != key]
    if len(before) == len(after):
        raise HTTPException(404, detail=f"Key {key} not found")
    write_env(path, after)
    return {"deleted": key}
