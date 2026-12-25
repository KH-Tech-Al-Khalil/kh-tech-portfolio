<template>
  <div class="wrap pb-4 pt-16 sm:pt-24">
    <p class="eyebrow"><span class="index" aria-hidden="true">404</span> Page not found</p>
    <h1 class="h-display mt-6 max-w-2xl">This page drifted <span class="accent">off-canvas</span></h1>
    <p class="lead mt-5 max-w-xl">The page you're looking for doesn't exist or may have moved.</p>
    <div class="mt-9 flex flex-wrap gap-3">
      <RouterLink to="/" class="btn-primary">Back home</RouterLink>
      <RouterLink to="/work" class="btn-ghost">Browse work</RouterLink>
    </div>
  </div>
</template>
