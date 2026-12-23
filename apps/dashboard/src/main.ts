import { createApp } from 'vue'
import App from './App.vue'
import { initPwa } from './lib/pwa'
import './style.css'

initPwa()
createApp(App).mount('#app')
