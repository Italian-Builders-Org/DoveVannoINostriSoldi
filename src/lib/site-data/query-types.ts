export class SiteDataNotFoundError extends Error {
  readonly similar: readonly string[];
  constructor(message: string, similar: readonly string[] = []) {
    super(message);
    this.similar = similar;
  }
}
export class SiteDataQueryError extends Error {}
export type SiteDataQuery = Readonly<{ code?: string; table?: string; query?: string; limit: number; offset: number }>;
export const SITE_DATA_MAX_LIMIT = 100;
