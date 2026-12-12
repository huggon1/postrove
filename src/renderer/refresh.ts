// Finish the current snapshot, then serve everyone who arrived during that
// read with one fresh snapshot. Writers await the read started after their edit.
export function coalesce(load: () => Promise<void>) {
  let running: Promise<void> | undefined;
  let queued: Promise<void> | undefined;
  function start() {
    queued = undefined;
    return (running = Promise.resolve()
      .then(load)
      .finally(() => {
        running = undefined;
      }));
  }
  return () => {
    if (queued) return queued;
    return running ? (queued = running.then(start, start)) : start();
  };
}
