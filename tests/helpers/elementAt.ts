/** `list[index]`; fails the test with a clear message when there is no such element. */
export function elementAt<T>(list: ArrayLike<T>, index: number): T {
  const item = list[index]
  if (item === undefined) throw new Error(`expected an element ${index}, but there are only ${list.length}`)
  return item
}
