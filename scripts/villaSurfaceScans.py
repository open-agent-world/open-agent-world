"""Fetch the villa's unmodified CC0 PBR maps from the Poly Haven API.

Run python scripts/villaSurfaceScans.py [wood stone ...] to restore local files.
The app loads only the corresponding JPEGs, never the remote API.
"""

import hashlib
import json
import sys
from pathlib import Path
from urllib.request import Request, urlopen


OUT = Path(__file__).resolve().parents[1] / "public/assets/villa-surfaces"
SOURCES = {
    "wood": "kitchen_wood",
    "cedar": "wood_table",
    "textile": "rough_linen",
    "tile": "sandstone_cracks",
    "plaster": "white_plaster_02",
    "granite": "rock_01",
    "rock": "mossy_rock",
    "moss": "forest_leaves_02",
    "roof": "grey_plaster_03",
}
CHANNELS = {"color": "Diffuse", "normal": "nor_gl", "roughness": "Rough"}


def fetch(url):
    headers = {"User-Agent": "Diva-Stage-VRM/1.0 (Japanese villa scene material import)"}
    with urlopen(Request(url, headers=headers), timeout=40) as response:
        return response.read()


def matches(data, item):
    return (len(data) == item["size"] and
            hashlib.md5(data, usedforsecurity=False).hexdigest() == item["md5"])


def download(name):
    slug = SOURCES[name]
    files = json.loads(fetch(f"https://api.polyhaven.com/files/{slug}"))
    print(f"{name} from https://polyhaven.com/a/{slug}")
    for channel, key in CHANNELS.items():
        item = files[key]["1k"]["jpg"]
        path = OUT / f"{name}-{channel}.jpg"
        if path.is_file() and matches(path.read_bytes(), item):
            continue
        data = fetch(item["url"])
        if not matches(data, item):
            raise ValueError(f"Size or checksum mismatch for {path.name}")
        path.write_bytes(data)
        print(f"  {path.name}  {len(data):,} bytes")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or SOURCES:
        download(name)
