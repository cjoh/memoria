from fastapi import APIRouter
from config import get_profiles, ensure_wiki_dirs

router = APIRouter()


@router.get("/")
def list_profiles():
    profiles = get_profiles()
    result = []
    for name, path in profiles.items():
        if name == "default":
            display = "Default"
        else:
            display = name.capitalize()
        result.append({
            "name": name,
            "wiki_root": str(path),
            "display_name": display,
        })
    return result
