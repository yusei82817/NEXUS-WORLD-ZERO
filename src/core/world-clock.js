const TOKYO_ZONE = 'Asia/Tokyo';

export function getTokyoDate(timestamp = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TOKYO_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(timestamp);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    year: Number(values.year), month: Number(values.month), day: Number(values.day),
    hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second),
    isoDate: `${values.year}-${values.month}-${values.day}`,
    secondsOfDay: Number(values.hour) * 3600 + Number(values.minute) * 60 + Number(values.second)
  };
}

export function formatTokyoDateTime(timestamp = Date.now()) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: TOKYO_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).format(timestamp);
}
