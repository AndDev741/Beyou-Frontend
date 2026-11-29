/**
 * The reader's route, built in one place: the sources tab, a citation, a quote block in the notes
 * and the editor all open it. Params are strings; `page` is the 1-based physical page.
 */
export type BookRouteTarget = {
  pageId: string;
  sourceId: string;
  page?: number | null;
  /** Text to flash once the page shows (a citation's excerpt, a quote). Cut to keep the route small. */
  flash?: string | null;
  /** Opened from the study room: "Ask" goes back to it instead of opening a new one. */
  fromStudy?: boolean;
};

const FLASH_MAX = 300;

export function bookRoute(target: BookRouteTarget) {
  const params: Record<string, string> = { pageId: target.pageId, sourceId: target.sourceId };
  if (target.page && target.page > 0) params.page = String(target.page);
  const flash = target.flash?.replace(/\s+/g, ' ').trim();
  if (flash) params.flash = flash.slice(0, FLASH_MAX);
  if (target.fromStudy) params.from = 'study';
  return { pathname: '/notebook-book' as const, params };
}
