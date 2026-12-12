"""Merge UI strings into messages/{en,hi,gu}.json.

Usage: python3 scripts/add-messages.py file.json
where file.json is {"namespace.key.sub": {"en": "...", "hi": "...", "gu": "..."}, ...}.
Hindi and Gujarati are drafts until a native speaker reviews them (I18N-07).
"""
import json, sys

entries = json.load(open(sys.argv[1]))
for lang in ("en", "hi", "gu"):
    path = f"messages/{lang}.json"
    data = json.load(open(path))
    for dotted, values in entries.items():
        node = data
        *parents, leaf = dotted.split(".")
        for p in parents:
            node = node.setdefault(p, {})
        node[leaf] = values[lang]
    with open(path, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
print(f"added {len(entries)} strings")
