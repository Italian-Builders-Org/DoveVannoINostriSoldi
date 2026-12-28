export type TrainstatsManifest = {
  built_at_utc: string;
  years: string[];
  delay_bucket_labels: string[];
  year_sharded: string[];
  pct_misure_scartate?: number;
  station_names_file?: string;
};