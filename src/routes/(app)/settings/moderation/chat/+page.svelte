<script lang="ts">
  import {_} from "tokimeki-i18n";
  import {agent, agents, settings} from "$lib/stores";
  import AgentsSelector from "$lib/components/acp/AgentsSelector.svelte";
  import LoadingSpinner from "$lib/components/ui/LoadingSpinner.svelte";
  import {onMount} from "svelte";
  import LabelSelector from "$lib/components/labeler/LabelSelector.svelte";
  import {toast} from "svelte-sonner";
  import SettingsHeader from "$lib/components/settings/SettingsHeader.svelte";
  import {getOwnRecord} from "$lib/listRecords";

  const CHAT_DECLARATION = 'chat.bsky.actor.declaration';

  let _agent = $agent;
  let ready = $state(false);
  let allowInComing = $state<string>();


  let chatAllowSelections = [
      {
          value: 'all',
          text: $_('chat_allow_all'),
      },
      {
          value: 'following',
          text: $_('chat_allow_following'),
      },
      {
          value: 'none',
          text: $_('chat_allow_none'),
      },
  ];

  async function handleAgentSelect(selected) {
      ready = false;
      _agent = selected.agent;
      await loadSettings();
      ready = true;
  }

  async function loadSettings() {
      const res = await _agent.xrpc.get('app.bsky.actor.getProfile', {actor: _agent.did()});
      allowInComing = res.associated?.chat?.allowIncoming || 'following';
  }

  async function changeSettings(value: string | undefined) {
      const agent = _agent;
      const previous = allowInComing;
      allowInComing = value;

      try {
          const record = await getOwnRecord(agent, CHAT_DECLARATION, 'self');
          await agent.xrpc.post('com.atproto.repo.putRecord', {
              collection: CHAT_DECLARATION,
              rkey: 'self',
              repo: agent.did(),
              record: {
                  ...record,
                  $type: CHAT_DECLARATION,
                  allowIncoming: value,
              }
          })
      } catch (e) {
          console.error(e);
          toast.error('Error!');

          if (_agent === agent && allowInComing === value) {
              allowInComing = previous;
          }
      }
  }

  onMount(async () => {
      await loadSettings();
      ready = true;
  })
</script>

<div>
  <SettingsHeader>
    {$_('settings_chat')}
  </SettingsHeader>

  <div class="settings-wrap">
    <p class="settings-description">{$_('chat_settings_description')}</p>

    <dl class="settings-group settings-group--boxed">
      <dt class="settings-group__name">
        {$_('chat_settings_allow_incoming')}
      </dt>

      <dd class="settings-group__content">
        {#if $agents.size > 1}
          <div class="chat-settings-agent-selector">
            <AgentsSelector onselect={handleAgentSelect}></AgentsSelector>
          </div>
        {/if}

        {#if (ready)}
          <LabelSelector name="gore" bind:value={() => allowInComing, changeSettings} contentLabelsSelections={chatAllowSelections}></LabelSelector>
        {:else}
          <div class="thread-loading">
            <LoadingSpinner></LoadingSpinner>
          </div>
        {/if}
      </dd>
    </dl>
  </div>
</div>

<style lang="postcss">
  .chat-settings-agent-selector {
      margin-bottom: 10px;
  }
</style>