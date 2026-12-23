<script lang="ts">
    import Trash2 from '@lucide/svelte/icons/trash-2';
    import {agent, reportModal} from "$lib/stores";
    import {_} from "tokimeki-i18n";
    import Menu from "$lib/components/ui/Menu.svelte";
    import Flag from '@lucide/svelte/icons/flag';
    import {toast} from "svelte-sonner";
    import {LIST_COLLECTION, LIST_ITEM_COLLECTION, STARTER_PACK_COLLECTION, applyWrites, deleteWrite, fetchListItemUris} from "$lib/listRecords";

  let { _agent = $agent, uri, cid = '', listUri = '', onclose = () => {}, isOwner = true } = $props();

    let isMenuOpen = $state(false);

    async function deleteStarterPack() {
        if (!uri) {
            return false;
        }

        if (!confirm($_('starter_pack_delete_confirm'))) {
            return false;
        }

        try {
            const itemUris = listUri ? await fetchListItemUris(_agent, listUri) : [];

            await applyWrites(_agent, [
                ...itemUris.map(itemUri => deleteWrite(LIST_ITEM_COLLECTION, itemUri)),
                ...(listUri ? [deleteWrite(LIST_COLLECTION, listUri)] : []),
                deleteWrite(STARTER_PACK_COLLECTION, uri),
            ]);

            onclose();
        } catch (e) {
            console.error(e);
            toast.error(e instanceof Error ? e.message : String(e));
        }
    }
</script>

<div class="list-menu-wrap">
  <Menu bind:isMenuOpen={isMenuOpen} buttonClassName="profile-menu-toggle">
    {#snippet ref()}
        <svg  xmlns="http://www.w3.org/2000/svg" width="4.5" height="18" viewBox="0 0 4.5 18">
        <path id="dots-horizontal-triple" d="M10.25,13.25A2.25,2.25,0,1,1,12.5,11,2.25,2.25,0,0,1,10.25,13.25Zm0-6.75A2.25,2.25,0,1,1,12.5,4.25,2.25,2.25,0,0,1,10.25,6.5Zm0,13.5a2.25,2.25,0,1,1,2.25-2.25A2.25,2.25,0,0,1,10.25,20Z" transform="translate(-8 -2)" fill="var(--text-color-3)"/>
      </svg>
      {/snippet}

    {#snippet content()}
        <ul  class="timeline-menu-list">
        {#if uri && isOwner}
          <li class="timeline-menu-list__item timeline-menu-list__item--mute">
            <button class="timeline-menu-list__button" onclick={deleteStarterPack}>
              <Trash2 color="var(--danger-color)" />
              <span class="text-danger">{$_('starter_pack_delete')}</span>
            </button>
          </li>
        {/if}

        {#if uri}
          <li class="timeline-menu-list__item">
            <button class="timeline-menu-list__button" onclick={() => { isMenuOpen = false; $reportModal = { open: true, data: { type: 'starterPack', uri: uri, cid: cid } } }}>
              <Flag size="18" color="var(--danger-color)"></Flag>
              <span class="text-danger">{$_('report')}</span>
            </button>
          </li>
        {/if}
      </ul>
      {/snippet}
  </Menu>
</div>

<style lang="postcss">
  .list-menu-wrap {
      position: absolute;
      right: 16px;
      top: 12px;
      z-index: 22;
  }
</style>
