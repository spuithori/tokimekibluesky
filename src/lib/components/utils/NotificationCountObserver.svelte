<script lang="ts">
  import {agentsByDid, pauseColumn, workerTimer} from "$lib/stores";
  import {onDestroy} from "svelte";
  import {getColumnState} from "$lib/classes/columnState.svelte";
  import type {NotificationSource} from "$lib/components/notification/notificationLedger";
  import {runAutoRefreshes} from "$lib/components/column/columnRefreshRegistry";
  import {isPollDue, pollNotificationCounts} from "$lib/components/notification/notificationPoll";

  const PUSH_DELAY_MS = 2000;
  const columnState = getColumnState();
  const pushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let lastPolledAt = 0;

  function poll(did?: string, source?: NotificationSource) {
      if ($pauseColumn || !columnState.isColumnsLoaded) {
          return;
      }
      if (!did) {
          lastPolledAt = Date.now();
      }
      pollNotificationCounts({
          columns: columnState.columns,
          agentFor: (target) => $agentsByDid.get(target),
          did,
          source,
      });
  }

  function handleTimer(event: MessageEvent<number>) {
      if ($pauseColumn) {
          return;
      }
      if (isPollDue(lastPolledAt, Date.now())) {
          poll();
      }
      runAutoRefreshes(event.data);
  }

  function handleServiceWorkerMessage(event: MessageEvent) {
      const did = event.data?.type === 'notification_event' ? event.data.data?.did : undefined;
      if (!did || pushTimers.has(did)) {
          return;
      }
      pushTimers.set(did, setTimeout(() => {
          pushTimers.delete(did);
          poll(did, 'bluesky');
      }, PUSH_DELAY_MS));
  }

  poll();
  $workerTimer.addEventListener('message', handleTimer);
  navigator.serviceWorker?.addEventListener('message', handleServiceWorkerMessage);

  onDestroy(() => {
      $workerTimer.removeEventListener('message', handleTimer);
      navigator.serviceWorker?.removeEventListener('message', handleServiceWorkerMessage);
      pushTimers.forEach(clearTimeout);
  })
</script>

<svelte:window ononline={() => poll()}></svelte:window>
