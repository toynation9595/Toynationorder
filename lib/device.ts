/** Short readable device from a user agent, e.g. "Android · Chrome". Order matters: most specific first. */
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPod/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Macintosh|Mac OS X/, "Mac"],
  [/Linux/, "Linux"],
];
const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

export function deviceFromUserAgent(ua: string | null): string {
  const find = (list: [RegExp, string][]) => list.find(([re]) => re.test(ua ?? ""))?.[1];
  return [find(SYSTEMS), find(BROWSERS)].filter(Boolean).join(" · ") || "Unknown device";
}
