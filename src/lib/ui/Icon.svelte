<script lang="ts">
  import { icons, type IconName } from './icons';

  const { name }: { name: IconName } = $props();
</script>

<svg viewBox="-0.5 -0.5 11 11" width="11" height="11" aria-hidden="true">
  <path d={icons[name]} fill="none" stroke="currentColor" />
</svg>

<style>
  svg {
    display: block;
    margin: auto;
  }
</style>
