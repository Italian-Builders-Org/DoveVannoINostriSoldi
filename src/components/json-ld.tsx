type JsonLdValue = Record<string, unknown> | readonly Record<string, unknown>[];

export function JsonLd({ data }: { data: JsonLdValue }) {
  const payload = Array.isArray(data) ? data : [data];
  return (
    <>
      {payload.map((node) => (
        <script
          // Each node is a distinct graph object; key stabilises React reconciliation.
          key={String(node["@type"] ?? node["@id"] ?? JSON.stringify(node).slice(0, 40))}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(node) }}
        />
      ))}
    </>
  );
}