import { createRouter, createWebHistory } from 'vue-router'
import { content } from '../lib/content'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: (to, _from, saved) => saved ?? (to.hash ? { el: to.hash } : { top: 0 }),
  routes: [
    { path: '/', name: 'home', component: () => import('../views/HomeView.vue'), meta: { title: '' } },
    { path: '/work', name: 'work', component: () => import('../views/WorkView.vue'), meta: { title: 'Work' } },
    { path: '/work/:slug', name: 'project', component: () => import('../views/ProjectView.vue'), meta: { title: 'Project' } },
    { path: '/team', name: 'team', component: () => import('../views/TeamView.vue'), meta: { title: 'Team' } },
    { path: '/contact', name: 'contact', component: () => import('../views/ContactView.vue'), meta: { title: 'Contact' } },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue'), meta: { title: 'Page not found' } },
  ],
})

router.afterEach((to) => {
  // Project pages title themselves after the project (the view-level watch
  // this replaces never fired on first load and raced this hook on
  // prev/next navigation, so the tab always read "Project — …").
  if (to.name === 'project') {
    const project = content.projects.find((p) => p.slug === to.params.slug)
    document.title = project
      ? `${project.title} — ${content.seo.title}`
      : `Project not found — ${content.seo.title}`
    return
  }
  const page = typeof to.meta.title === 'string' && to.meta.title ? `${to.meta.title} — ` : ''
  document.title = `${page}${content.seo.title}`
})

export default router
