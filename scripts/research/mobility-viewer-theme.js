(() => {
  // Follow the DVNS theme: the explorer lives in a same-origin iframe of /mappe/mobilita.
  const root = document.documentElement;
  const system = () => (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const apply = (theme) => { root.dataset.theme = theme === "dark" || theme === "light" ? theme : system(); };
  try {
    const site = window.parent !== window ? window.parent.document.documentElement : null;
    if (site) {
      apply(site.dataset.theme);
      new MutationObserver(() => apply(site.dataset.theme)).observe(site, { attributes: true, attributeFilter: ["data-theme"] });
      return;
    }
  } catch {
    // Cross-origin parent: fall back to the system preference.
  }
  apply(system());
})();
