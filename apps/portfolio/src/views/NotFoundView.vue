<template>
  <div class="mx-auto max-w-3xl px-5 pt-24 text-center">
    <div class="glass-card p-12">
      <p class="gradient-text text-7xl font-black" aria-hidden="true">404</p>
      <h1 class="mt-4 text-3xl font-black">This page drifted off-canvas</h1>
      <p class="muted mx-auto mt-3 max-w-md text-lg">The page you're looking for doesn't exist or may have moved.</p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <RouterLink to="/" class="btn-primary">Back home</RouterLink>
        <RouterLink to="/work" class="btn-ghost">Browse work</RouterLink>
      </div>
    </div>
  </div>
</template>
