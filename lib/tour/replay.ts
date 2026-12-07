/** The line under "Take the tour": how many steps the tour has for the Modules held now. The tour is short, so it always says about a minute. */
export const replayLine = (stepCount: number): string => `${stepCount} ${stepCount === 1 ? "step" : "steps"} · about 1 minute`;
