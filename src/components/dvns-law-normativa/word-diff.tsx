"use client";

import type { DvnsLawSampleDiff, DvnsLawWordDiffOp } from "@/lib/dvns-law-versioning";

import styles from "@/app/dvns-law/dvns-law.module.css";

function opsFromDiff(diff: DvnsLawSampleDiff): readonly DvnsLawWordDiffOp[] {
  const raw = diff.word_diff;
  if (typeof raw === "string") {
    if (!raw.trim()) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed as readonly DvnsLawWordDiffOp[];
    } catch {
      return [["eq", raw]];
    }
    return [];
  }
  return raw;
}

export function WordDiffView({ diff }: { diff: DvnsLawSampleDiff }) {
  const ops = opsFromDiff(diff);
  if (ops.length === 0) {
    return (
      <p className={styles.note}>
        Anteprima del diff non disponibile
        {diff.word_diff_truncated ? " (testo abbreviato nel dataset di vetrina)." : "."}
      </p>
    );
  }
  return (
    <div className={styles.wordDiff} lang="it">
      {ops.map((op, index) => {
        const kind = op[0];
        const text = op[1];
        if (kind === "ins") return <ins key={index}>{text}</ins>;
        if (kind === "del") return <del key={index}>{text}</del>;
        return <span key={index}>{text}</span>;
      })}
      {diff.word_diff_truncated ? (
        <p className={styles.note}>Il confronto parola per parola è abbreviato nel dataset di vetrina.</p>
      ) : null}
    </div>
  );
}