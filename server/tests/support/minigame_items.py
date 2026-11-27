import json
from pathlib import Path

ITEM_TYPES = {
    row["id"]: (row["type"], 0)
    for row in json.loads(
        (
            Path(__file__).resolve().parents[3]
            / "server/web/src/data/items_catalog.json"
        ).read_text("utf-8")
    )
}
