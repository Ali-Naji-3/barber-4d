/** Looks up an element by id and checks its type, so a typo fails at start-up and not later. */
export function byId<E extends Element>(id: string, type: new () => E): E {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Expected #${id} to be a ${type.name}`);
  return found;
}
