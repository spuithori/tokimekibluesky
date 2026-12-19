<script lang="ts">
    import { _ } from 'tokimeki-i18n';
    import CallIncoming from '$lib/calls/CallIncoming.svelte';
</script>

<CallIncoming src="/pwa-192x192.png" name="TOKIMEKI" handle="@tokimeki.blue" kind={$_('call_voice')}></CallIncoming>
