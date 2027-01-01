import type { Followable } from "./Statechart"

// What stops each chart following its actors. Kept by element: a chart moved in the page is drawn anew and follows on.
const following = new WeakMap<Element, Set<() => void>>()

/** Shows where `actor` is on the chart, and sends it the events clicked there. Returns what stops that. */
export function follow(element: HTMLElement, actor: Followable) {
  const show = () => Object.assign(element, { snapshot: actor.getPersistedSnapshot(), live: true })
  const sent = (event: Event) => event instanceof CustomEvent && actor.send(event.detail)
  show()
  const subscription = actor.subscribe(show)
  element.addEventListener("send", sent)
  const stops = following.get(element) ?? new Set()
  const stop = () => {
    subscription.unsubscribe()
    element.removeEventListener("send", sent)
    stops.delete(stop)
  }
  following.set(element, stops.add(stop))
  return stop
}

/** Stops everything `element` follows. */
export function unfollow(element: HTMLElement) {
  for (const stop of following.get(element) ?? []) stop()
}
