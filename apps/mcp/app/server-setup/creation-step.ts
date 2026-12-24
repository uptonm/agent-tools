/** Ties a `state` to making this service's app, so it's no good for anything else. */
export const creationStep = (service: string) => `${service}-create`;
