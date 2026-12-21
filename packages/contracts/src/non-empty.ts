/** A list with a first element, as `z.discriminatedUnion` asks for. One per catalogue item. */
export function nonEmpty<T>(list: readonly T[]): [T, ...T[]] {
  const [first, ...rest] = list;
  if (first === undefined) throw new Error('The list is empty');
  return [first, ...rest];
}
