export default function editDistance(first: string, second: string): number {
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);

  for (let firstIndex = 1; firstIndex <= first.length; firstIndex += 1) {
    let diagonal = previous[0] ?? 0;
    previous[0] = firstIndex;
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex += 1) {
      const saved = previous[secondIndex] ?? 0;
      const cost = first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1;
      previous[secondIndex] = Math.min(
        (previous[secondIndex] ?? 0) + 1,
        (previous[secondIndex - 1] ?? 0) + 1,
        diagonal + cost,
      );
      diagonal = saved;
    }
  }

  return previous[second.length] ?? 0;
}
