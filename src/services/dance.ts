export async function getDanceIndex(signal?: AbortSignal) {
  const response = await fetch('/assets/market/dances/index.json', { signal });
  if (!response.ok) throw new Error('无法读取本地舞蹈目录');
  const data = await response.json();
  const installed = process.env.NEXT_PUBLIC_DANCE_IDS?.split(',') ?? [];
  data.dances = data.dances.filter(({ danceId }: { danceId: string }) => installed.includes(danceId));
  return data;
}
