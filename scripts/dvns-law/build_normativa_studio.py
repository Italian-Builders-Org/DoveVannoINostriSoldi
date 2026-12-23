"""Build data/dvns-law/normativa-studio.json, the only file read by /dvns-law/normativa.

Input: the showcase JSON exported from the versioning database (not kept in the repository).
Usage: python3 scripts/dvns-law/build_normativa_studio.py SHOWCASE.json AS_OF OUTPUT.json

Rules:
- versions that take effect after AS_OF are left out;
- versions without any change to the text (metadata_only) are left out;
- counts by act type come from the previous archive (dvns_leggi.atti) until the
  versioning export carries the type: `by_type.provisional` says so.
"""
import json
import re
import sys

LAWS = [
    ("030U1398", "Codice penale"),
    ("042U0262", "Codice civile"),
    ("088G0492", "Codice di procedura penale"),
    ("072U0633", "Decreto IVA"),
    ("086U0917", "Testo unico imposte sui redditi"),
    ("006G0171", "Codice dell'ambiente"),
    ("092G0306", "Codice della strada"),
    ("040U1443", "Codice di procedura civile"),
    ("098G0348", "Testo unico immigrazione"),
    ("070U0300", "Statuto dei lavoratori"),
    ("047U0001", "Costituzione"),
]
EXAMPLES = [("art_9__para_1", "2022-03-09"), ("art_41__para_1", "2022-03-09"),
            ("art_33__para_1", "2023-10-22"), ("art_81__para_1", "2012-05-08")]
TYPES = [("Regio decreto", 87727), ("Decreto del Presidente della Repubblica", 47289), ("Legge", 32577),
         ("Regio decreto-legge", 10048), ("Decreto luogotenenziale", 7463), ("Decreto-legge", 3849),
         ("Decreto legislativo", 2932)]
TYPES_TOTAL = 200156
BUDGET = {"006G0318": 2007, "012G0252": 2013, "13G00191": 2014, "14G00203": 2015, "15G00222": 2016,
          "17G00222": 2018, "18G00172": 2019, "22G00211": 2023, "25G00212": 2026}
BULK = [("010G0236", "Decreto legislativo 212/2010", 2010), ("25G00056", "Legge 56/2025", 2025),
        ("010G0249", "D.P.R. 248/2010", 2010)]


def accents(text: str) -> str:
    """Normattiva writes a' e' i' o' u' for accented vowels: restore them for reading."""
    text = re.sub(r"\b(n|perch|affinch|poich|finch)e'(?=[\s,.;:]|$)", r"\1é", text)
    text = re.sub(r"\bE'(?=\s)", "È", text)
    return re.sub(r"([aeiou])'(?=[\s,.;:]|$)", lambda m: "àèìòù"["aeiou".index(m[1])], text)


def main(source: str, as_of: str, output: str) -> None:
    data = json.load(open(source, encoding="utf-8"))
    meta, stats = data["meta"], data["global_stats"]
    acts = {a["codice"]: a for a in data["featured_acts"]}

    def changes(act):
        return sorted(c["effective_date"] for c in act["commits"]
                      if c["commit_type"] not in ("initial", "metadata_only") and c["effective_date"] <= as_of)

    laws = [{"codice": k, "name": n, "since": acts[k]["gu_date"], "changes": changes(acts[k])} for k, n in LAWS]

    constitution = acts["047U0001"]
    commits = {c["id"]: c for c in constitution["commits"]}
    articles: dict[int, list] = {}
    for diff in constitution["sample_diffs"]:
        match = re.fullmatch(r"art_(\d+)__para_1", diff["node_key"])
        commit = commits[diff["commit_id"]]
        # The 1948 row is a typo fixed in the source, not a constitutional reform.
        if not match or commit["effective_date"] > as_of or commit["effective_date"] < "1949":
            continue
        articles.setdefault(int(match[1]), []).append({
            "date": commit["effective_date"],
            "by": ", ".join(s["source_label"] for s in commit["sources"]),
            "added": diff["words_added"], "deleted": diff["words_deleted"],
            "repealed": diff["change_type"] == "repealed",
        })
    for rows in articles.values():
        rows.sort(key=lambda r: r["date"])

    examples = []
    for key, date in EXAMPLES:
        diff = next(d for d in constitution["sample_diffs"]
                    if d["node_key"] == key and commits[d["commit_id"]]["effective_date"] == date)
        ops = diff["word_diff"] if isinstance(diff["word_diff"], list) else json.loads(diff["word_diff"])
        assert "".join(t for o, t in ops if o != "del").replace(" ", "") == diff["new_text"].replace(" ", ""), key
        assert "".join(t for o, t in ops if o != "ins").replace(" ", "") == diff["old_text"].replace(" ", ""), key
        examples.append({"article": int(key.split("_")[1]), "date": date,
                         "by": commits[diff["commit_id"]]["sources"][0]["source_label"],
                         "added": diff["words_added"], "deleted": diff["words_deleted"], "diff": [[op, accents(text)] for op, text in ops]})

    links = {r["source_codice"]: r for r in stats["top_omnibus_sources"]}
    result = {
        "as_of": as_of,
        "source_db_sha256": meta["source_db_sha256"],
        "corpus": {"acts": meta["corpus_acts"], "versions": meta["corpus_versions"], "nodes": meta["corpus_unique_nodes"],
                   "diffs": meta["corpus_diffs"], "links": meta["corpus_inverse_links"], "modifying_acts": meta["distinct_modifying_acts"]},
        "by_decade": [{"decade": int(r["decade"][:4]), "acts": r["acts"]} for r in stats["by_decade"] if r["decade"][:4].isdigit()],
        "without_date": sum(r["acts"] for r in stats["by_decade"] if not r["decade"][:4].isdigit()),
        "by_type": {"provisional": True, "total": TYPES_TOTAL, "rows": [{"type": t, "acts": n} for t, n in TYPES]},
        "repealed": sum(n for k, n in stats["repealed_breakdown"].items() if k in ("testo", "elenco")),
        "bulk_repealers": [{"codice": c, "name": n, "year": y, "acts": links[c]["acts_modified"]} for c, n, y in BULK],
        "budget_laws": [{"codice": c, "year": y, "acts": links[c]["acts_modified"]} for c, y in BUDGET.items()],
        "laws": laws,
        "constitution": {"articles": 139, "changed": [{"article": k, "changes": v} for k, v in sorted(articles.items())]},
        "examples": examples,
    }
    with open(output, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, indent=1)
        handle.write("\n")


if __name__ == "__main__":
    main(*sys.argv[1:4])
