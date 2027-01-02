export default function LoadingPolitici() {
  return (
    <main className="shell page">
      <div className="page-intro">
        {/* Not an h1: this screen and the finished page share the DOM until React swaps them. */}
        <div className="loading-title" role="status">Caricamento…</div>
        <p>Stiamo preparando la pagina e le fonti ufficiali.</p>
      </div>
    </main>
  );
}
