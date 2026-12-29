import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import config from "@/config";
import { resolveTimezone } from "@/utils/resolveTimezone";

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * The published date a post shows and, when it was modified on a later calendar
 * day, the updated date. Both are read in the post's timezone.
 */
export function getPostDates({
  pubDatetime,
  modDatetime,
  timezone: postTimezone,
}: {
  pubDatetime: string | Date;
  modDatetime?: string | Date | null;
  timezone?: string;
}) {
  const zone = resolveTimezone(postTimezone ?? config.site.timezone);
  const toShown = (value: string | Date) => {
    const datetime = dayjs(value).tz(zone);
    return { datetime, date: datetime.format("YYYY-MM-DD") };
  };

  const published = toShown(pubDatetime);
  const modified = modDatetime ? toShown(modDatetime) : null;
  // YYYY-MM-DD strings compare in date order.
  const updated = modified && modified.date > published.date ? modified : null;
  return { published, updated };
}
