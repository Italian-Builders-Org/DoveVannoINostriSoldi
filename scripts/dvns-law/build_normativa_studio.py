"""Build data/dvns-law/normativa-studio.json, the only file read by /dvns-law/normativa.

Input, both exported from the versioning database and not kept in the repository:
- SHOWCASE.json: texts and changes of the Constitution, corpus totals;
- FIGURES.json: figures of the whole corpus (round 12), whose `as_of` is the reference date.
Usage: python3 scripts/dvns-law/build_normativa_studio.py SHOWCASE.json FIGURES.json OUTPUT.json

Rules:
- versions that take effect after `as_of` are left out;
- versions that change no word or number are left out, with two versions of the public
  contracts code in which the source changed the layout and then restored it;
- the four groups of `status` are exclusive and add up to the whole corpus.
"""
import json
import re
import sys
from pathlib import Path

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
TYPES = ["Regio decreto", "Decreto del Presidente della Repubblica", "Legge", "Regio decreto-legge",
         "Decreto luogotenenziale", "Decreto-legge", "Decreto legislativo"]
BULK = [("010G0236", "Decreto legislativo 212/2010", 2010), ("25G00056", "Legge 56/2025", 2025),
        ("010G0249", "D.P.R. 248/2010", 2010)]


def accents(text: str) -> str:
    """Normattiva writes a' e' i' o' u' for accented vowels: restore them for reading."""
    text = re.sub(r"\b(n|perch|affinch|poich|finch)e'(?=[\s,.;:]|$)", r"\1é", text)
    text = re.sub(r"\bE'(?=\s)", "È", text)
    return re.sub(r"([aeiou])'(?=[\s,.;:]|$)", lambda m: "àèìòù"["aeiou".index(m[1])], text)


def main(source: str, figures: str, output: str) -> None:
    data, corpus = (json.loads(Path(p).read_text(encoding="utf-8")) for p in (source, figures))
    as_of, rankings = corpus["as_of"], corpus["punto_5_classifiche"]
    assert corpus["source_db_sha256"] == data["meta"]["source_db_sha256"], "exports of different databases"
    meta, stats = data["meta"], data["global_stats"]
    acts = {a["codice"]: a for a in data["featured_acts"]}

    dates = {a["codice"]: a["effective_date"] for a in rankings["aggiunta_1_date_versioni_valide_11_atti"]["atti"]}
    laws = [{"codice": k, "name": n, "since": acts[k]["gu_date"], "changes": sorted(dates[k])} for k, n in LAWS]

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

    types = {r["tipo_da_urn"]: r["acts"] for r in corpus["punto_1_tipo_di_atto"]["by_tipo_da_urn"]}
    status = corpus["punto_3_abrogazioni"]["partizione_mutualmente_esclusiva"]
    repealers = {r["source_codice"]: r["atti_abrogati"] for r in rankings["top_30_abrogatori_in_blocco"]}
    budgets = rankings["aggiunta_2_leggi_finanziarie_stabilita_bilancio_2001_2026"]["leggi"]
    result = {
        "as_of": as_of,
        "source_db_sha256": meta["source_db_sha256"],
        "corpus": {"acts": meta["corpus_acts"], "versions": meta["corpus_versions"], "nodes": meta["corpus_unique_nodes"],
                   "diffs": meta["corpus_diffs"], "links": meta["corpus_inverse_links"], "modifying_acts": meta["distinct_modifying_acts"]},
        "by_decade": [{"decade": int(r["decade"][:4]), "acts": r["acts"]} for r in stats["by_decade"] if r["decade"][:4].isdigit()],
        "without_date": sum(r["acts"] for r in stats["by_decade"] if not r["decade"][:4].isdigit()),
        "by_type": {"total": sum(types.values()), "rows": [{"type": t, "acts": types[t]} for t in TYPES]},
        "status": {"repealed": status["abrogati_entro_as_of"], "repealed_later": status["abrogati_con_effetto_futuro"],
                   "lapsed": status["decreti_legge_decaduti_o_non_convertiti"], "none": status["nessuna_abrogazione_trovata"]},
        "bulk_repealers": [{"codice": c, "name": n, "year": y, "acts": repealers[c]} for c, n, y in BULK],
        "budget_laws": [{"codice": r["codice"], "year": r["anno_finanziario"], "acts": r["atti_modificati"]} for r in budgets],
        "laws": laws,
        "constitution": {"articles": 139, "changed": [{"article": k, "changes": v} for k, v in sorted(articles.items())]},
        "examples": examples,
    }
    with open(output, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, indent=1)
        handle.write("\n")


if __name__ == "__main__":
    main(*sys.argv[1:4])
