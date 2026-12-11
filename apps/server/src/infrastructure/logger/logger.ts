// Deliberately accept a static event name rather than database errors or request bodies.
export const logger = { error(event: string) { console.error('[multigame] ' + event) }, info(event: string) { console.info('[multigame] ' + event) } }
