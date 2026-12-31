export function showTime(value: string | number) {
  return new Date(value).toLocaleString("en-IN", { hour12: true });
}
