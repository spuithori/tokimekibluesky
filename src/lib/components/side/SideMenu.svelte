<script lang="ts">
    import { _ } from 'tokimeki-i18n';
    import { settings } from '$lib/stores';
    import { offset, shift, size } from 'svelte-floating-ui/dom';
    import { createFloatingActions } from 'svelte-floating-ui';
    import { overlayFly } from '$lib/theme/motion';
    import AppWindowMac from '@lucide/svelte/icons/app-window-mac';
    import Bell from '@lucide/svelte/icons/bell';
    import CircleArrowUp from '@lucide/svelte/icons/circle-arrow-up';
    import Columns3 from '@lucide/svelte/icons/columns-3';
    import GanttChartSquare from '@lucide/svelte/icons/gantt-chart-square';
    import Heart from '@lucide/svelte/icons/heart';
    import MessageCircleMore from '@lucide/svelte/icons/message-circle-more';
    import PanelBottomOpen from '@lucide/svelte/icons/panel-bottom-open';
    import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
    import Pin from '@lucide/svelte/icons/pin';
    import PinOff from '@lucide/svelte/icons/pin-off';
    import RectangleVertical from '@lucide/svelte/icons/rectangle-vertical';
    import RefreshCcw from '@lucide/svelte/icons/refresh-ccw';
    import Search from '@lucide/svelte/icons/search';
    import Settings from '@lucide/svelte/icons/settings';
    import Square from '@lucide/svelte/icons/square';
    import TrendingUp from '@lucide/svelte/icons/trending-up';
    import UserRound from '@lucide/svelte/icons/user-round';
    import Clapperboard from '@lucide/svelte/icons/clapperboard';
    import Layers from '@lucide/svelte/icons/layers';
    import Database from '@lucide/svelte/icons/database';
    import Phone from '@lucide/svelte/icons/phone';
    import ArrowRight from '@lucide/svelte/icons/arrow-right';
    import { atmospherePresets } from '$lib/atmosphere/presets';
    import { publishState } from '$lib/classes/publishState.svelte';
    import {ALL_ITEMS, sideState} from "$lib/classes/sideState.svelte";

    const fanPresets = atmospherePresets.slice(0, 5);

    let { onclose, onaction, onkakizome, footer = false } = $props();
    let el = $state();
    let placement = $derived.by(() => {
        if (footer) {
            return 'top';
        } else if (publishState.isBottom) {
            return 'right-end';
        } else {
            return 'bottom';
        }
    });
    let mainAxis = $derived.by(() => {
        if (footer) {
            return 64;
        } else if (publishState.isBottom) {
            return 16;
        } else {
            return 8;
        }
    })

    const [ floatingRef, floatingContent ] = createFloatingActions({
        strategy: 'absolute',
        placement: placement,
        middleware: [
            offset({
                alignmentAxis: 8,
                mainAxis: mainAxis,
            }),
            shift(),
            size({
              apply({availableWidth, availableHeight, elements}) {
                Object.assign(elements.floating.style, {
                  maxHeight: `${Math.max(0, availableHeight - 16)}px`,
                });
              },
            }),
        ]
    });

    $effect(() => {
        if (el) {
            el.showModal();
        }
    });

    $effect(() => {
        localStorage.setItem('sideItems', JSON.stringify(sideState.items));
    });

    function handleClick (event) {
        const rect = el.getBoundingClientRect();
        const isInDialog = (rect.top <= event.clientY && event.clientY <= rect.top + rect.height && rect.left <= event.clientX && event.clientX <= rect.left + rect.width);

        if (!isInDialog) {
            onclose();
        }
    }
</script>

{#snippet kakizomeBanner()}
  <button class="kakizome-banner" type="button" onclick={onkakizome}>
    <span aria-hidden="true">🎍</span>
    {$_('kakizome_everyone')}
  </button>
{/snippet}

{#snippet supportBanner()}
  <a class="support-banner" href="/settings/support" onclick={onclose}>
    <img class="support-banner__logo" src="/favicon.png" alt="" width="32" height="32" decoding="async">
    <div class="support-banner__body">
      <p class="support-banner__title">{$_('support_banner_title')}</p>
      <p class="support-banner__lead">{$_('support_banner_lead')}</p>
    </div>
  </a>
{/snippet}

{#snippet appsBanner()}
  <a class="apps-banner" href="/atmosphere" onclick={onclose}>
    <div class="apps-banner__fan">
      {#each fanPresets as preset (preset.id)}
        <img class="apps-banner__icon" src={preset.icon} alt="" width="34" height="34" decoding="async">
      {/each}
    </div>
    <div class="apps-banner__body">
      <p class="apps-banner__title">{$_('atmosphere')} <small>Atmosphere</small></p>
      <p class="apps-banner__lead">{$_('atmosphere_banner_lead')}</p>
    </div>
    <span class="apps-banner__cta">{$_('atmosphere_banner_cta')}<ArrowRight size="14"></ArrowRight></span>
  </a>
{/snippet}

<div use:floatingRef></div>

<dialog class="side-menu" class:side-menu--bottom={publishState.isBottom} transition:overlayFly="{{ y: 16, duration: 250 }}" bind:this={el} onclose={onclose} onclick={handleClick} use:floatingContent>
  <div class="side-menu-row">
    <div class="side-menu-sp-header only-mobile">
      <a class="side-bar-button" href="/settings" onclick={onclose}>
        <Settings color="var(--bar-bottom-icon-color)"></Settings>
      </a>
    </div>

    <dl class="settings-group settings-group--column settings-group--pb0 only-mobile">
      <dt class="settings-group__name">
        {$_('fixed_footer')}
      </dt>

      <dd class="settings-group__content">
        <div class="input-toggle">
          <input class="input-toggle__input" type="checkbox" id="fixedFooter" bind:checked={$settings.design.fixedFooter}><label class="input-toggle__label" for="fixedFooter"></label>
        </div>
      </dd>
    </dl>

    <div class="only-mobile">
      {@render kakizomeBanner()}
      {@render appsBanner()}
      {@render supportBanner()}
    </div>

    <ul class="side-items-list">
      {#each ALL_ITEMS as item}
        <li class="side-items-list__item">
          {#if (item === 'workspace')}
            <Layers size="18" color="var(--nav-secondary-icon-color)"></Layers>
          {:else if (item === 'feeds')}
            <GanttChartSquare size="18" color="var(--nav-secondary-icon-color)"></GanttChartSquare>
          {:else if (item === 'chat')}
            <MessageCircleMore size="18" color="var(--nav-secondary-icon-color)"></MessageCircleMore>
          {:else if (item === 'notifications')}
            <Bell size="18" color="var(--nav-secondary-icon-color)"></Bell>
          {:else if (item === 'search')}
            <Search size="18" color="var(--nav-secondary-icon-color)"></Search>
          {:else if (item === 'topic')}
            <TrendingUp size="18" color="var(--nav-secondary-icon-color)"></TrendingUp>
          {:else if (item === 'profile')}
            <UserRound size="18" color="var(--nav-secondary-icon-color)"></UserRound>
          {:else if (item === 'refresher')}
            <RefreshCcw size="18" color="var(--nav-secondary-icon-color)"></RefreshCcw>
          {:else if (item === 'scroll-top')}
            <CircleArrowUp size="18" color="var(--nav-secondary-icon-color)"></CircleArrowUp>
          {:else if (item === 'columns')}
            <Square size="18" color="var(--nav-secondary-icon-color)"></Square>
          {:else if (item === 'tokmek')}
            <Clapperboard size="18" color="var(--nav-secondary-icon-color)"></Clapperboard>
          {:else if (item === 'viewer')}
            <Database size="18" color="var(--nav-secondary-icon-color)"></Database>
          {:else if (item === 'call')}
            <Phone size="18" color="var(--nav-secondary-icon-color)"></Phone>
          {/if}

          <button class="side-items-list__button" onclick={() => {onaction(item)}}>
            {$_(item)}
          </button>

          {#if (sideState.items.includes(item))}
            <button class="side-items-list__pin" onclick={() => {sideState.unpin(item)}}>
              <PinOff size="16" color="var(--primary-color)"></PinOff>
            </button>
          {:else}
            <button class="side-items-list__pin" onclick={() => {sideState.pin(item)}}>
              <Pin size="16" color="var(--primary-color)"></Pin>
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    <div class="side-menu-divider">
      <div class="side-menu-divider__icon">
        <Heart size="12" color="var(--border-color-1)" strokeWidth={3}></Heart>
      </div>
    </div>
  </div>

  <div class="side-menu-row only-pc">
    <div class="side-menu-item">
      <dl class="settings-group">
        <dt class="settings-group__name">
          {$_('publish_position')}
        </dt>

        <dd class="settings-group__content">
          <div class="radio-group">
            <div class="radio radio--boxed">
              <input type="radio" bind:group={publishState.layout} id="publishPositionLeft" name="publishPosition" value={'left'}>
              <label for="publishPositionLeft">
                <span class="radio__ui"></span>
                <PanelLeftOpen size="16"></PanelLeftOpen>
                {$_('publish_position_left')}
              </label>
            </div>

            <div class="radio radio--boxed">
              <input type="radio" bind:group={publishState.layout} id="publishPositionBottom" name="publishPosition" value={'bottom'}>
              <label for="publishPositionBottom">
                <span class="radio__ui"></span>
                <PanelBottomOpen size="16"></PanelBottomOpen>
                {$_('publish_position_bottom')}
              </label>
            </div>

            <div class="radio radio--boxed">
              <input type="radio" bind:group={publishState.layout} id="publishPositionPopup" name="publishPosition" value={'popup'}>
              <label for="publishPositionPopup">
                <span class="radio__ui"></span>
                <AppWindowMac size="16"></AppWindowMac>
                {$_('publish_position_popup')}
              </label>
            </div>
          </div>
        </dd>
      </dl>
    </div>

    <div class="side-menu-item">
      <div class="layout-radio-group">
        <div class="layout-radio" class:layout-radio--current={$settings.design?.layout === 'decks'}>
          <input type="radio" bind:group={$settings.design.layout} id="layoutDecks" name="layout" value={'decks'}>
          <label for="layoutDecks">
            <Columns3 size="22" color="var(--radio-current-color)"></Columns3>
            {$_('layout_decks')}
          </label>
        </div>

        <div class="layout-radio" class:layout-radio--current={$settings.design?.layout === 'default'}>
          <input type="radio" bind:group={$settings.design.layout} id="layoutDefault" name="layout" value={'default'}>
          <label for="layoutDefault">
            <RectangleVertical size="22" color="var(--radio-current-color)"></RectangleVertical>
            {$_('layout_single')}
          </label>
        </div>
      </div>
    </div>

    <div class="side-menu-item">
      {@render kakizomeBanner()}
      {@render appsBanner()}
      {@render supportBanner()}
    </div>
  </div>
</dialog>

<style lang="postcss">
  .side-menu {
      position: absolute;
      top: 0;
      left: 0;
      padding: 16px;
      border-radius: var(--radius-overlay, var(--border-radius-3));
      background: var(--side-popup-bg, var(--surface-raised, var(--bg-color-1)));
      backdrop-filter: var(--side-popup-backdrop-filter, none);
      min-width: 200px;
      min-height: 200px;
      z-index: 100;
      box-shadow: var(--elevation-2, 0 3px 6px var(--box-shadow-color-1));
      border: none;
      color: var(--text-color-1);
      display: grid;
      grid-template-columns: repeat(2, auto);
      gap: 48px;

      @media (max-width: 767px) {
          min-width: 0;
          display: block;
      }

      &::backdrop {
          background-color: transparent;
      }
  }

  .side-menu-row {
      min-width: 168px;
      position: relative;

      @media (max-width: 767px) {
          min-width: 0;
      }
  }

  .side-items-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 0;
      font-size: 14px;

      &__item {
          height: 36px;
          width: 180px;
          border-radius: var(--border-radius-3);
          border: var(--side-popup-item-border, 2px solid var(--border-color-1));
          background: var(--side-popup-item-bg, none);
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 0 4px 0 8px;
          position: relative;

          @media (max-width: 767px) {
              height: 42px;
              font-weight: bold;
          }
      }

      &__pin {
          margin-left: auto;
          width: 30px;
          height: 30px;
          display: grid;
          place-content: center;
      }

      &__button {
          color: var(--text-color-1);

          &::before {
              content: '';
              display: block;
              position: absolute;
              top: 0;
              bottom: 0;
              left: 0;
              right: 36px;
          }
      }
  }

  .side-menu-divider {
      position: absolute;
      top: 16px;
      bottom: 16px;
      left: calc(100% + 24px);
      width: 1px;
      background: linear-gradient(var(--border-color-1) calc(50% - 12px), transparent 0 calc(50% + 12px), var(--border-color-1) 0);

      @media (max-width: 767px) {
          display: none;
      }

      &__icon {
          position: absolute;
          width: 16px;
          height: 24px;
          display: grid;
          place-content: center;
          background-color: var(--side-menu-divider-icon-bg, var(--bg-color-1));
          top: 0;
          bottom: 0;
          left: -7.5px;
          margin: auto;
      }
  }

  .kakizome-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 168px;
      min-height: 42px;
      margin-top: 12px;
      padding: 8px 12px;
      border-radius: var(--border-radius-4);
      background: linear-gradient(135deg, #e74c3c, #c0392b);
      color: #fff;
      font-size: 13px;
      font-weight: bold;
      line-height: 1.3;
      text-align: left;
      transition: box-shadow .15s ease;

      @media (max-width: 767px) {
          width: 180px;
          min-height: 46px;
      }

      &:hover {
          box-shadow: 0 4px 12px var(--box-shadow-color-1);
      }
  }

  .apps-banner {
      --apps-banner-to: color-mix(in srgb, var(--primary-color) 82%, #000);
      --apps-banner-ink: #fff;
      display: block;
      width: 168px;
      margin-top: 12px;
      padding: 14px 12px 12px;
      border-radius: var(--border-radius-4);
      background: linear-gradient(150deg, var(--primary-color), var(--apps-banner-to));
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .08);
      color: var(--apps-banner-ink);
      text-decoration: none;
      transition: box-shadow .15s ease;

      @supports (color: oklch(from red l c h)) {
          --apps-banner-to: oklch(from var(--primary-color) calc(l - 0.1) c h);
          --apps-banner-ink: oklch(from var(--primary-color) clamp(0.16, calc((0.7 - l) * 100), 1) 0 h);
      }

      @media (max-width: 767px) {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          align-items: center;
          gap: 10px;
          width: 180px;
          margin: 12px 0 0;
          padding: 8px 10px 8px 12px;
      }

      &:hover {
          box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .08), 0 4px 12px var(--box-shadow-color-1);
      }

      &__fan {
          position: relative;
          width: 142px;
          height: 46px;
          margin: 0 auto 10px;

          @media (max-width: 767px) {
              width: 46px;
              height: 22px;
              margin: 0;
          }
      }

      &__icon {
          position: absolute;
          top: 4px;
          left: var(--x);
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background-color: #fff;
          box-shadow: 0 2px 6px rgba(0, 0, 0, .25);
          transform: rotate(var(--r)) translateY(var(--y));

          &:nth-child(1) { --x: 0; --r: -18deg; --y: 8px; }
          &:nth-child(2) { --x: 27px; --r: -9deg; --y: 2px; }
          &:nth-child(3) { --x: 54px; --r: 0deg; --y: 0; z-index: 1; }
          &:nth-child(4) { --x: 81px; --r: 9deg; --y: 2px; }
          &:nth-child(5) { --x: 108px; --r: 18deg; --y: 8px; }

          @media (max-width: 767px) {
              top: 0;
              left: calc(var(--i) * 12px);
              width: 22px;
              height: 22px;
              border-radius: 6px;
              box-shadow: 0 0 0 1.5px var(--primary-color), 0 1px 3px rgba(0, 0, 0, .2);
              transform: none;
              z-index: var(--i);

              &:nth-child(1) { --i: 0; }
              &:nth-child(2) { --i: 1; }
              &:nth-child(3) { --i: 2; }
              &:nth-child(n + 4) { display: none; }
          }
      }

      &__body {
          min-width: 0;
      }

      &__title {
          display: flex;
          align-items: baseline;
          gap: 6px;
          font-size: 14px;
          font-weight: bold;
          line-height: 1.2;

          @media (max-width: 767px) {
              font-size: 13px;
          }

          small {
              font-size: 10px;
              font-weight: normal;
              letter-spacing: .02em;
              opacity: .8;

              @media (max-width: 767px) {
                  display: none;
              }
          }
      }

      &__lead {
          margin: 5px 0 8px;
          font-size: 11.5px;
          line-height: 1.5;
          opacity: .8;

          @media (max-width: 767px) {
              margin: 1px 0 0;
              font-size: 10px;
              line-height: 1.3;
              white-space: nowrap;
          }
      }

      &__cta {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          font-size: 12px;
          font-weight: bold;

          @media (max-width: 767px) {
              display: none;
          }
      }
  }

  .support-banner {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 9px;
      width: 168px;
      margin-top: 12px;
      padding: 10px 12px 10px 10px;
      border-radius: var(--border-radius-4);
      background:
          radial-gradient(120% 120% at 100% 0%, color-mix(in srgb, #ffa3b2 40%, transparent), transparent 60%),
          radial-gradient(100% 120% at 0% 100%, color-mix(in srgb, #75c0e5 44%, transparent), transparent 62%),
          linear-gradient(180deg, color-mix(in srgb, #caecee 50%, var(--bg-color-1)), var(--bg-color-1));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-color-1) 8%, transparent);
      color: var(--text-color-1);
      text-decoration: none;
      transition: box-shadow .15s ease;

      @media (max-width: 767px) {
          gap: 10px;
          width: 180px;
          min-height: 46px;
          margin: 12px 0 0;
          padding: 8px 10px 8px 12px;
      }

      &:hover {
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-color-1) 8%, transparent), 0 4px 12px var(--box-shadow-color-1);
      }

      &__logo {
          width: 30px;
          height: 30px;
          border-radius: 8px;
          box-shadow: 0 2px 6px color-mix(in srgb, #923ec9 24%, transparent);

          @media (max-width: 767px) {
              width: 22px;
              height: 22px;
              border-radius: 6px;
          }
      }

      &__body {
          min-width: 0;
      }

      &__title {
          font-size: 12.5px;
          font-weight: bold;
          line-height: 1.2;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;

          @media (max-width: 767px) {
              font-size: 13px;
          }
      }

      &__lead {
          margin: 3px 0 0;
          font-size: 11px;
          line-height: 1.4;
          color: var(--text-color-2);
          text-wrap: pretty;

          @media (max-width: 767px) {
              display: none;
          }
      }
  }

  .settings-group--pb0 {
      padding-bottom: 0;
  }

  .side-menu-sp-header {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 8px;
      padding-top: 4px;
  }

  .side-bar-button {
      outline: none !important;
  }
</style>