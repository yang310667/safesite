import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { Dialog, Notify, Quasar } from 'quasar';
import '@quasar/extras/material-icons/material-icons.css';
import 'quasar/src/css/index.sass';
import './styles/main.scss';

import App from './App.vue';
import { router } from './router';

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.use(Quasar, {
  plugins: {
    Notify,
    Dialog,
  },
  config: {
    notify: {
      position: 'top-right',
      timeout: 3000,
    },
  },
});

// Recover automatically if GitHub Pages deploy invalidated an old lazy-loaded route chunk
router.onError((err) => {
  const msg = String(err?.message || '');
  if (/Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) {
    const key = 'safesite_chunk_reload_once';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  }
});

app.mount('#app');
