import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import config from "@/config";
import { resolveTimezone } from "@/utils/resolveTimezone";

dayjs.extend(utc);
dayjs.extend(timezone);

/** The date a post shows: its modified date when later than published, in its timezone. */
export function getDisplayDate({
  pubDatetime,
  modDatetime,
  timezone: postTimezone,
}: {
  pubDatetime: string | Date;
  modDatetime?: string | Date | null;
  timezone?: string;
}) {
  const isModified = Boolean(modDatetime && modDatetime > pubDatetime);
  const datetime = dayjs(isModified ? modDatetime : pubDatetime).tz(
    resolveTimezone(postTimezone ?? config.site.timezone)
  );
  return { datetime, isModified, date: datetime.format("D MMM, YYYY") };
}
