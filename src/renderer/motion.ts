// Animated DOM changes through view transitions.

const motionOff = () => document.documentElement.dataset["motion"] === "off"

// Morphs from the current layout to the one change produces
export const transition = (change: () => void) => {
  if (motionOff() || !document.startViewTransition) {
    change()
    return
  }
  document.startViewTransition(change)
}

// Transition name for an element, safe for any id
export const transitionName = (prefix: string, id: string) => `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`
