/** Stable entry point kept from the starter; the rules live in domain/. */
import { Input, present, State, transition } from "./domain/campaign";
import { Conditions } from "./domain/types";
import { current } from "./sky";
export { opening } from "./domain/campaign";
export type { State } from "./domain/campaign";
export const decide = (
  before: State,
  c: Input,
  actor: string,
  world: Conditions = current,
) => transition(before, c, actor, world);
export const view = (s: State, world: Conditions = current) =>
  present(s, world);
