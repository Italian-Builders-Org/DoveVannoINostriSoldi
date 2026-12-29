import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Eurodeputati eletti in Italia",
};

export default function PoliticiEuropaLoading() {
  return (
    <main className="shell page">
      <div className="page-intro">
        {/* Not an h1: this screen and the finished page share the DOM until React swaps them. */}
        <div className="loading-title" role="status">Caricamento eurodeputati…</div>
        <p>Stiamo preparando l’elenco ufficiale del Parlamento europeo.</p>
      </div>
    </main>
  );
}
