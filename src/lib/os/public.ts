import "server-only";
import { unstable_cache } from "next/cache";
import type { Sort, Topic } from "@/lib/os/model";
import { PAGE_SIZE } from "@/lib/os/model";
import { store } from "@/lib/os/store";

/**
 * Visitors all see the same thing, so their pages read the database at most
 * once a minute for each address; members' reads carry their votes and are not
 * shared. Every write clears the tag. Searches are free text: they are never
 * cached, and the page limits them.
 */
export const OS_TAG = "dvns-os";
const options = { revalidate: 60, tags: [OS_TAG] };

/** In the menu of every page, for members too. */
export const topicList = unstable_cache(() => store.topics(), ["dvns-os-argomenti"], options);

export const MAX_PAGES = 20;
export const visitorList = unstable_cache(
  (sort: Sort, topic: Topic | null, page: number) =>
    store.list(null, { sort, topic, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
  ["dvns-os-elenco"], options);
export const visitorDiscussion = unstable_cache((id: number) => store.discussion(null, id), ["dvns-os-discussione"], options);
