import { useTranslation } from "@getpaseo/plugin/client";
import { memo } from "react";
import { type StyleProp, Text, type TextStyle } from "react-native";
import { useMinuteClock } from "../clock";
import { compactTime } from "../domain/time";
import { messages } from "../i18n";

const MONTH_KEYS = [
  "time.months.m0",
  "time.months.m1",
  "time.months.m2",
  "time.months.m3",
  "time.months.m4",
  "time.months.m5",
  "time.months.m6",
  "time.months.m7",
  "time.months.m8",
  "time.months.m9",
  "time.months.m10",
  "time.months.m11",
] as const;

/** 只有这段文字订阅分钟时钟，跨分钟时整行不重渲染。 */
export const RelativeTime = memo(function RelativeTime({
  ts,
  style,
}: {
  readonly ts: number;
  readonly style: StyleProp<TextStyle>;
}) {
  const now = useMinuteClock();
  const { t } = useTranslation(messages);
  const value = compactTime(ts, now);
  if (!value) return null;

  let text: string;
  switch (value.unit) {
    case "now":
      text = t("time.now");
      break;
    case "minutes":
      text = t("time.minutes", { count: value.value });
      break;
    case "hours":
      text = t("time.hours", { count: value.value });
      break;
    case "days":
      text = t("time.days", { count: value.value });
      break;
    case "date":
      text = t("time.date", { month: t(MONTH_KEYS[value.month] ?? "time.months.m0"), day: value.day });
      break;
  }
  return (
    <Text numberOfLines={1} style={style}>
      {text}
    </Text>
  );
});
